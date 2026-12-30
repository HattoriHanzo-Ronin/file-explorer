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

/** API operations and remote change subscriptions */
export default interface ApiClient {
    restoreOperations(): Promise<void>;

    refreshSocketSession(): Promise<ApiResponse<void>>;

    closeSocketSession(): Promise<void>;

    clearSocketSession(): void;

    suspendSocketSession(): void;

    addFtpChangeListener(listener: (notification: SocketNotification) => void): () => void;

    addSocketReconnectListener(listener: () => void): () => void;

    clearSettledOperations(): void;

    upload(params: UploadOperationRequest): Promise<ApiResponse<RemoteDirectoryOperationResult>>;

    download(params: DownloadOperationRequest): Promise<ApiResponse<void>>;

    login(request: LoginRequest): Promise<ApiResponse<LoginResponse>>;

    refreshToken(request: RefreshTokenRequest): Promise<ApiResponse<RefreshTokenResponse>>;

    logout(request: LogoutRequest): Promise<ApiResponse<void>>;

    updateUsername(request: UpdateUsernameRequest): Promise<ApiResponse<UpdateUsernameResponse>>;

    updatePassword(request: UpdatePasswordRequest): Promise<ApiResponse<void>>;

    getDirectory(dir?: string): Promise<ApiResponse<GetDirectoryResponse>>;

    getThumbnailStatus(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailStatus>>;

    getThumbnail(request: ThumbnailRequest): Promise<ApiResponse<ThumbnailResponse>>;

    createDirectory(request: CreateDirectoryRequest): Promise<ApiResponse<CreateDirectoryResponse>>;

    moveEntries(request: MoveEntriesRequest): Promise<ApiResponse<MoveEntriesResponse>>;

    copyEntries(request: CopyEntriesRequest): Promise<ApiResponse<CopyEntriesResponse>>;

    renameEntry(request: RenameEntryRequest): Promise<ApiResponse<RenameEntryResponse>>;

    deleteEntries(request: DeleteEntriesRequest): Promise<ApiResponse<DeleteEntriesResponse>>;

    setAccessToken(accessToken: string | null): void;
}
