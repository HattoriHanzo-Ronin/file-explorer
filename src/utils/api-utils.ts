import axios, { isAxiosError } from "axios";
import { FILE_OPERATION_NOTIFICATION_TEXTS } from "../constants/file-operations";
import type { ApiError, ApiValidationErrorDetail } from "../types/api-error";
import type { ApiResponse } from "../types/api-response";
import type {
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    RefreshTokenRequest,
    RefreshTokenResponse
} from "../types/auth";
import type {
    CreateDirectoryRequest,
    CreateDirectoryResponse,
    CopyEntriesRequest,
    CopyEntriesResponse,
    DeleteEntriesRequest,
    DeleteEntriesResponse,
    FtpEntry,
    GetDirectoryResponse,
    MoveEntriesRequest,
    MoveEntriesResponse,
    RenameEntryRequest,
    RenameEntryResponse,
    ThumbnailRequest,
    ThumbnailResponse,
    ThumbnailStatus
} from "../types/ftp";
import type { UpdatePasswordRequest, UpdateUsernameRequest, UpdateUsernameResponse } from "../types/users";
import type {
    DownloadOperationRequest,
    RemoteDirectoryOperationResult,
    UploadOperationRequest
} from "../types/file-operations";
import type { SocketNotification, SocketSession } from "../types/socket-session";
import type RemoteFileManager from "./operations/remote-file-manager";
import type { Storage } from "./storage/storage";
import { STORAGE_KEYS } from "../constants/storage";

/**
 * API client
 *
 * @author HattoriHanzo-Ronin
 */
export default class ApiUtils {
    private static readonly AUTH_REQUEST_TIMEOUT_MS = 10000;
    private readonly remoteFileManager: RemoteFileManager;
    private readonly storage: Storage;
    private readonly apiUrl: string;
    private socket: WebSocket | null = null;
    private socketSession: SocketSession | null = null;
    private socketConnection: Promise<void> | null = null;
    private cancelSocketConnection: (() => void) | null = null;
    private readonly ftpChangeListeners = new Set<(notification: SocketNotification) => void>();
    private readonly socketReconnectListeners = new Set<() => void>();
    private socketSessionRequest: Promise<ApiResponse<void>> | null = null;
    private isSocketSessionSuspended = true;
    private socketGeneration = 0;

    constructor(remoteFileManager: RemoteFileManager, storage: Storage, apiUrl: string) {
        this.remoteFileManager = remoteFileManager;
        this.storage = storage;
        this.apiUrl = apiUrl;
    }

    /**
     * Restores persisted transfer state
     */
    async restoreOperations(): Promise<void> {
        await this.remoteFileManager.restore();
    }

    /**
     * Creates or renews the socket session
     */
    async refreshSocketSession(): Promise<ApiResponse<void>> {
        this.isSocketSessionSuspended = false;
        if (this.socketSessionRequest) {
            return this.socketSessionRequest;
        }

        this.socketSessionRequest = this.executeSocketSessionRefresh().finally(() => {
            this.socketSessionRequest = null;
        });
        return this.socketSessionRequest;
    }

    /**
     * Closes the current socket session
     */
    async closeSocketSession(): Promise<void> {
        const session = this.socketSession;
        this.suspendSocketSession();
        this.socketSession = null;
        if (!session) {
            return;
        }

        await this.executeRequest(async () => {
            await axios.delete(this.buildUrl(`socket-sessions/${session.id}`));
        });
    }

    /** Clears the local socket state */
    clearSocketSession(): void {
        this.suspendSocketSession();
        this.socketSession = null;
    }

    /** Suspends the socket session */
    suspendSocketSession(): void {
        this.isSocketSessionSuspended = true;
        this.socketGeneration++;
        this.closeSocket();
    }

    /** Adds an FTP change listener */
    addFtpChangeListener(listener: (notification: SocketNotification) => void): () => void {
        this.ftpChangeListeners.add(listener);
        return () => this.ftpChangeListeners.delete(listener);
    }

    /** Adds a socket reconnection listener */
    addSocketReconnectListener(listener: () => void): () => void {
        this.socketReconnectListeners.add(listener);
        return () => this.socketReconnectListeners.delete(listener);
    }

    /** Clears completed remote operations */
    clearSettledOperations(): void {
        this.remoteFileManager.clearSettled();
    }

    /**
     * Uploads local entries to a remote directory
     *
     * @param params.items Local entries
     * @param params.remoteDir Remote directory
     * @returns Updated remote directory
     */
    async upload(params: UploadOperationRequest): Promise<ApiResponse<RemoteDirectoryOperationResult>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.upload(params);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Downloads remote entries to a local directory
     *
     * @param params.items Remote entries
     * @param params.remoteDir Remote directory
     * @param params.localRoot Local storage root
     * @param params.localDir Local directory
     * @returns Download response
     */
    download(params: DownloadOperationRequest): Promise<ApiResponse<void>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.download(params);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Returns the login result
     *
     * @param request.username Username
     * @param request.password Password
     * @returns Login response
     */
    async login(request: LoginRequest): Promise<ApiResponse<LoginResponse>> {
        return this.executeRequest(async () => {
            const { data } = await axios.post<LoginResponse>(this.buildUrl("auth"), request, {
                timeout: ApiUtils.AUTH_REQUEST_TIMEOUT_MS
            });
            return data;
        });
    }

    /**
     * Returns refreshed authentication tokens
     *
     * @param request.refreshToken Refresh token
     * @returns Refresh token response
     */
    async refreshToken(request: RefreshTokenRequest): Promise<ApiResponse<RefreshTokenResponse>> {
        return this.executeRequest(async () => {
            const { data } = await axios.post<RefreshTokenResponse>(this.buildUrl("auth/refresh"), request, {
                timeout: ApiUtils.AUTH_REQUEST_TIMEOUT_MS
            });
            return data;
        });
    }

    /**
     * Closes the current session
     *
     * @param request.refreshToken Refresh token
     * @returns Logout response
     */
    async logout(request: LogoutRequest): Promise<ApiResponse<void>> {
        return this.executeRequest(async () => {
            await axios.delete<void>(this.buildUrl("auth"), { data: request });
        });
    }

    /**
     * Updates the current username
     *
     * @param request.id User identifier
     * @param request.username New username
     * @returns Updated username
     */
    async updateUsername(request: UpdateUsernameRequest): Promise<ApiResponse<UpdateUsernameResponse>> {
        return this.executeRequest(async () => {
            const { data } = await axios.put<UpdateUsernameResponse>(this.buildUrl("users"), {
                ...request,
                username: request.username.trim()
            });
            return data;
        });
    }

    /**
     * Updates the current password
     *
     * @param request.currentPassword Current password
     * @param request.newPassword New password
     * @returns Update response
     */
    async updatePassword(request: UpdatePasswordRequest): Promise<ApiResponse<void>> {
        return this.executeRequest(async () => {
            await axios.patch<void>(this.buildUrl("users/password"), request);
        });
    }

    /**
     * Returns the entries in a remote directory
     *
     * @param dir Remote directory
     * @returns Directory entries
     */
    async getDirectory(dir?: string): Promise<ApiResponse<GetDirectoryResponse>> {
        return this.executeRequest(async () => {
            const { data, headers } = await axios.get<FtpEntry[]>(this.buildUrl("ftp"), {
                params: { dir: this.normalizeDir(dir) }
            });
            return { entries: data, version: String(headers["data-version"] ?? "") };
        });
    }

    /**
     * Returns the current FTP thumbnail status
     *
     * @param request.dir Remote directory
     * @param request.name File name
     * @returns Thumbnail status
     */
    async getThumbnailStatus(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailStatus>> {
        return this.executeRequest(async () => {
            const { dir, name } = request;
            const { headers, status } = await axios.head(this.buildUrl(`ftp/thumbnail/${encodeURIComponent(name)}`), {
                params: { dir: this.normalizeDir(dir) },
                validateStatus: (responseStatus) => [200, 204, 404].includes(responseStatus)
            });
            if (status === 404) {
                return "PENDING";
            }

            if (status === 204) {
                return "UNAVAILABLE";
            }

            const contentType = headers["content-type"];
            return typeof contentType === "string" && contentType.startsWith("image/jpeg")
                ? "AVAILABLE"
                : "UNAVAILABLE";
        });
    }

    /**
     * Returns the current FTP thumbnail state and authenticated image source
     *
     * @param request.dir Remote directory
     * @param request.name File name
     * @returns Thumbnail response
     */
    async getThumbnail(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailResponse>> {
        const result = await this.getThumbnailStatus(request);
        if (!result.success) {
            return result;
        }

        const { data: status } = result;
        if (status !== "AVAILABLE") {
            return { success: true, data: { status } };
        }

        const accessToken = await this.storage.get<string>(STORAGE_KEYS.accessToken);
        const { dir, name } = request;
        const normalizedDir = this.normalizeDir(dir);
        const query = normalizedDir ? `?dir=${encodeURIComponent(normalizedDir)}` : "";
        return {
            success: true,
            data: {
                status: "AVAILABLE",
                uri: `${this.buildUrl(`ftp/thumbnail/${encodeURIComponent(name)}`)}${query}`,
                headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
            }
        };
    }

    /**
     * Creates a remote directory
     *
     * @param request.dir Remote directory
     * @param request.name Directory name
     * @returns Updated directory entries
     */
    async createDirectory(request: CreateDirectoryRequest): Promise<ApiResponse<CreateDirectoryResponse>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.createDirectory(request);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Moves remote entries
     *
     * @param request.dir Source directory
     * @param request.entries Entries to move
     * @param request.destination Destination directory
     * @returns Updated origin and destination directories
     */
    async moveEntries(request: MoveEntriesRequest): Promise<ApiResponse<MoveEntriesResponse>> {
        if (this.normalizeDir(request.dir) === this.normalizeDir(request.destination)) {
            return {
                success: false,
                error: { code: "INVALID_DESTINATION", message: "El directorio de origen y destino es el mismo" }
            };
        }

        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.move(request);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Copies remote entries
     *
     * @param request.dir Source directory
     * @param request.entries Entries to copy
     * @param request.destination Destination directory
     * @returns Updated destination directory
     */
    async copyEntries(request: CopyEntriesRequest): Promise<ApiResponse<CopyEntriesResponse>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.copy(request);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Renames a remote entry
     *
     * @param request.dir Remote directory
     * @param request.entry Entry to rename
     * @param request.newName New name
     * @returns Updated directory entries
     */
    async renameEntry(request: RenameEntryRequest): Promise<ApiResponse<RenameEntryResponse>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.rename(request);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    /**
     * Deletes remote entries
     *
     * @param request.dir Remote directory
     * @param request.entries Entries to delete
     * @returns Updated directory
     */
    async deleteEntries(request: DeleteEntriesRequest): Promise<ApiResponse<DeleteEntriesResponse>> {
        return this.executeRequest(async () => {
            const result = await this.remoteFileManager.delete(request);
            if (!result.success) {
                throw result.error;
            }

            return result.data;
        });
    }

    private buildUrl(entity: string): string {
        return `${this.apiUrl}/${entity}`;
    }

    /** Recreates missing sessions and waits for the socket connection */
    private async executeSocketSessionRefresh(): Promise<ApiResponse<void>> {
        const currentSession = this.socketSession;
        const session = currentSession
            ? await this.executeRequest(async () => {
                  const { data } = await axios.post<SocketSession>(
                      this.buildUrl(`socket-sessions/${currentSession.id}/refresh`)
                  );
                  return data;
              })
            : await this.executeRequest(async () => {
                  const { data } = await axios.post<SocketSession>(this.buildUrl("socket-sessions"));
                  return data;
              });
        if (!session.success && this.socketSession && session.error.code === "SOCKET_SESSION_NOT_FOUND") {
            this.socketSession = null;
            this.closeSocket();
            return this.executeSocketSessionRefresh();
        }

        if (!session.success) {
            return { success: false, error: session.error };
        }

        this.socketSession = session.data;
        return this.executeRequest(() => this.openSocket());
    }

    /** Opens a single connection and discards work superseded by suspension */
    private async openSocket(): Promise<void> {
        if (this.isSocketSessionSuspended) {
            return;
        }

        if (!this.socketSession) {
            throw new Error("Socket session not found");
        }

        if (this.socket?.readyState === WebSocket.OPEN) {
            return;
        }

        if (this.socketConnection) {
            await this.socketConnection;
            return;
        }

        const generation = this.socketGeneration;
        const accessToken = await this.storage.get<string>(STORAGE_KEYS.accessToken);
        if (!accessToken) {
            throw new Error("Access token not found");
        }

        if (this.isSocketSessionSuspended || !this.socketSession) {
            return;
        }

        if (generation !== this.socketGeneration) {
            await this.openSocket();
            return;
        }

        const socket = new WebSocket(this.buildSocketUrl(this.socketSession.id));
        let opened = false;
        this.socket = socket;
        this.socketConnection = new Promise((resolve, reject) => {
            this.cancelSocketConnection = reject;
            socket.onopen = () => {
                if (this.socket !== socket) {
                    reject();
                    return;
                }

                opened = true;
                this.cancelSocketConnection = null;
                this.socketConnection = null;
                socket.send(JSON.stringify({ accessToken, entities: ["ftp"] }));
                resolve();
            };
            socket.onmessage = ({ data }) => {
                if (this.socket === socket) {
                    this.handleSocketMessage(data);
                }
            };
            socket.onerror = () => {
                if (this.socket === socket) {
                    this.closeSocket();
                    if (opened) {
                        this.requestSocketReconnect();
                    }
                }

                reject();
            };
            socket.onclose = () => {
                if (this.socket !== socket) {
                    reject();
                    return;
                }

                this.cancelSocketConnection = null;
                this.socketConnection = null;
                this.socket = null;
                if (!opened) {
                    reject();
                    return;
                }

                this.requestSocketReconnect();
            };
        });
        await this.socketConnection;
    }

    private handleSocketMessage(data: string): void {
        try {
            const response = JSON.parse(data) as SocketNotification | ApiError;
            if ("code" in response) {
                this.socketSession = null;
                this.closeSocket();
                this.requestSocketReconnect();
                return;
            }

            if (response.entity !== "ftp" || typeof response.dir !== "string" || typeof response.version !== "string") {
                return;
            }

            if (this.remoteFileManager.isRemoteDirectoryBusy(response.dir)) {
                return;
            }

            this.ftpChangeListeners.forEach((listener) => listener(response));
        } catch {
            return;
        }
    }

    private requestSocketReconnect(): void {
        if (!this.isSocketSessionSuspended) {
            this.socketReconnectListeners.forEach((listener) => listener());
        }
    }

    private closeSocket(): void {
        const socket = this.socket;
        this.socket = null;
        this.socketConnection = null;
        this.cancelSocketConnection?.();
        this.cancelSocketConnection = null;
        socket?.close();
    }

    private buildSocketUrl(id: string): string {
        const url = new URL(this.apiUrl);
        const protocol = url.protocol === "https:" ? "wss:" : "ws:";
        return `${protocol}//${url.host}/events/${encodeURIComponent(id)}`;
    }

    private normalizeDir(dir?: string): string | undefined {
        return dir?.trim() ? dir : undefined;
    }

    /**
     * Returns a normalized API response
     *
     * @param callback API request
     * @returns Normalized API response
     */
    private async executeRequest<T>(callback: () => Promise<T>): Promise<ApiResponse<T>> {
        try {
            return { success: true, data: await callback() };
        } catch (err) {
            const { failed, serverConnection } = FILE_OPERATION_NOTIFICATION_TEXTS;
            let error: ApiError = { code: "FILE_OPERATION_FAILED", message: failed };
            if (isAxiosError<unknown>(err)) {
                if (err.response) {
                    const { data, status } = err.response;
                    const apiError = this.readApiError(data);
                    if (apiError) {
                        error = apiError;
                    } else if ([502, 503, 504].includes(status)) {
                        error = { code: "NETWORK_ERROR", message: serverConnection };
                    }
                } else if (
                    ["ERR_NETWORK", "ECONNREFUSED", "ECONNABORTED", "ETIMEDOUT", "ENOTFOUND"].includes(err.code ?? "")
                ) {
                    error = { code: "NETWORK_ERROR", message: serverConnection };
                }
            } else {
                error = this.readApiError(err) ?? error;
            }

            return { success: false, error };
        }
    }

    private readApiError(body: unknown): ApiError | undefined {
        let value = body;
        if (typeof value === "string") {
            try {
                value = JSON.parse(value);
            } catch {
                return undefined;
            }
        }

        if (
            typeof value !== "object" ||
            value === null ||
            !("code" in value) ||
            typeof value.code !== "string" ||
            !("message" in value) ||
            typeof value.message !== "string"
        ) {
            return undefined;
        }

        const { code, message } = value;
        if (!("details" in value) || !Array.isArray(value.details)) {
            return { code, message };
        }

        const details = value.details.filter((detail: unknown): detail is ApiValidationErrorDetail => {
            if (
                typeof detail !== "object" ||
                detail === null ||
                !("message" in detail) ||
                typeof detail.message !== "string"
            ) {
                return false;
            }

            return !("field" in detail) || detail.field === undefined || typeof detail.field === "string";
        });
        return { code, message, details };
    }
}
