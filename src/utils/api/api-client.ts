import type { ApiResponse } from "../../types/api-response";
import type {
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    RefreshTokenRequest,
    RefreshTokenResponse
} from "../../types/auth";
import type {
    CreateDirectoryRequest,
    CreateDirectoryResponse,
    CopyEntriesRequest,
    CopyEntriesResponse,
    DeleteEntriesRequest,
    DeleteEntriesResponse,
    GetDirectoryResponse,
    MoveEntriesRequest,
    MoveEntriesResponse,
    RenameEntryRequest,
    RenameEntryResponse,
    ThumbnailRequest,
    ThumbnailResponse,
    ThumbnailStatus
} from "../../types/ftp";
import type { UpdatePasswordRequest, UpdateUsernameRequest, UpdateUsernameResponse } from "../../types/users";
import type {
    DownloadOperationRequest,
    RemoteDirectoryOperationResult,
    UploadOperationRequest
} from "../../types/file-operations";
import type { SocketNotification } from "../../types/socket-session";

/**
 * API operations and remote change subscriptions
 *
 * @author HattoriHanzo-Ronin
 */
export default interface ApiClient {
    /**
     * Restores persisted transfer state
     */
    restoreOperations(): Promise<void>;

    /**
     * Creates or renews the socket session
     *
     * @returns Socket session refresh response
     */
    refreshSocketSession(): Promise<ApiResponse<void>>;

    /**
     * Closes the current socket session
     */
    closeSocketSession(): Promise<void>;

    /** Clears the local socket state */
    clearSocketSession(): void;

    /** Suspends the socket session */
    suspendSocketSession(): void;

    /**
     * Adds an FTP change listener
     *
     * @param listener Remote directory change listener
     * @returns Listener cleanup
     */
    addFtpChangeListener(listener: (notification: SocketNotification) => void): () => void;

    /**
     * Adds a socket reconnection listener
     *
     * @param listener Socket reconnection listener
     * @returns Listener cleanup
     */
    addSocketReconnectListener(listener: () => void): () => void;

    /** Clears completed remote operations */
    clearSettledOperations(): void;

    /**
     * Uploads local entries to a remote directory
     *
     * @param params.items Local entries
     * @param params.remoteDir Remote directory
     * @returns Updated remote directory
     */
    upload(params: UploadOperationRequest): Promise<ApiResponse<RemoteDirectoryOperationResult>>;

    /**
     * Downloads remote entries to a local directory
     *
     * @param params.items Remote entries
     * @param params.remoteDir Remote directory
     * @param params.localRoot Local storage root
     * @param params.localDir Local directory
     * @returns Download response
     */
    download(params: DownloadOperationRequest): Promise<ApiResponse<void>>;

    /**
     * Returns the login result
     *
     * @param request.username Username
     * @param request.password Password
     * @returns Login response
     */
    login(request: LoginRequest): Promise<ApiResponse<LoginResponse>>;

    /**
     * Returns refreshed authentication tokens
     *
     * @param request.refreshToken Refresh token
     * @returns Refresh token response
     */
    refreshToken(request: RefreshTokenRequest): Promise<ApiResponse<RefreshTokenResponse>>;

    /**
     * Closes the current session
     *
     * @param request.refreshToken Refresh token
     * @returns Logout response
     */
    logout(request: LogoutRequest): Promise<ApiResponse<void>>;

    /**
     * Updates the current username
     *
     * @param request.id User identifier
     * @param request.username New username
     * @returns Updated username
     */
    updateUsername(request: UpdateUsernameRequest): Promise<ApiResponse<UpdateUsernameResponse>>;

    /**
     * Updates the current password
     *
     * @param request.currentPassword Current password
     * @param request.newPassword New password
     * @returns Update response
     */
    updatePassword(request: UpdatePasswordRequest): Promise<ApiResponse<void>>;

    /**
     * Returns the entries in a remote directory
     *
     * @param dir Remote directory
     * @returns Directory entries
     */
    getDirectory(dir?: string): Promise<ApiResponse<GetDirectoryResponse>>;

    /**
     * Returns the current FTP thumbnail status
     *
     * @param request.dir Remote directory
     * @param request.name File name
     * @returns Thumbnail status
     */
    getThumbnailStatus(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailStatus>>;

    /**
     * Returns the current FTP thumbnail state and authenticated image source
     *
     * @param request.dir Remote directory
     * @param request.name File name
     * @returns Thumbnail response
     */
    getThumbnail(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailResponse>>;

    /**
     * Creates a remote directory
     *
     * @param request.dir Remote directory
     * @param request.name Directory name
     * @returns Updated directory entries
     */
    createDirectory(request: CreateDirectoryRequest): Promise<ApiResponse<CreateDirectoryResponse>>;

    /**
     * Moves remote entries
     *
     * @param request.dir Source directory
     * @param request.entries Entries to move
     * @param request.destination Destination directory
     * @returns Updated origin and destination directories
     */
    moveEntries(request: MoveEntriesRequest): Promise<ApiResponse<MoveEntriesResponse>>;

    /**
     * Copies remote entries
     *
     * @param request.dir Source directory
     * @param request.entries Entries to copy
     * @param request.destination Destination directory
     * @returns Updated destination directory
     */
    copyEntries(request: CopyEntriesRequest): Promise<ApiResponse<CopyEntriesResponse>>;

    /**
     * Renames a remote entry
     *
     * @param request.dir Remote directory
     * @param request.entry Entry to rename
     * @param request.newName New name
     * @returns Updated directory entries
     */
    renameEntry(request: RenameEntryRequest): Promise<ApiResponse<RenameEntryResponse>>;

    /**
     * Deletes remote entries
     *
     * @param request.dir Remote directory
     * @param request.entries Entries to delete
     * @returns Updated directory
     */
    deleteEntries(request: DeleteEntriesRequest): Promise<ApiResponse<DeleteEntriesResponse>>;

    /**
     * Updates the access token used for API requests
     *
     * @param accessToken Access token or null when clearing the session
     */
    setAccessToken(accessToken: string | null): void;
}
