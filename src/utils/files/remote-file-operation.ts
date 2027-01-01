import type {
    FileOperationSnapshot,
    NativeDownloadRequest,
    NativeRemoteDeleteRequest,
    NativeRemoteCopyRequest,
    NativeRemoteMoveRequest,
    NativeRemoteMkdirRequest,
    NativeRemoteRenameRequest,
    NativeUploadRequest
} from "../../types/file-operations";

/**
 * Remote background file operation contract
 *
 * @author HattoriHanzo-Ronin
 */
export default interface RemoteFileOperation {
    /**
     * Starts an upload operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.entries Local entries to upload
     * @returns Operation identifier
     */
    startUpload(request: NativeUploadRequest): Promise<string>;

    /**
     * Starts a download operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.destination Local destination
     * @param request.entries Remote entries to download
     * @returns Operation identifier
     */
    startDownload(request: NativeDownloadRequest): Promise<string>;

    /**
     * Starts a remote delete operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.entries Entries to delete
     * @returns Operation identifier
     */
    startDelete(request: NativeRemoteDeleteRequest): Promise<string>;

    /**
     * Starts a remote directory creation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Parent remote directory
     * @param request.name Directory name
     * @returns Operation identifier
     */
    startMkdir(request: NativeRemoteMkdirRequest): Promise<string>;

    /**
     * Starts a remote rename operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.entry Entry to rename
     * @param request.newName New name
     * @returns Operation identifier
     */
    startRename(request: NativeRemoteRenameRequest): Promise<string>;

    /**
     * Starts a remote move operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.destination Destination directory
     * @param request.entries Entries to move
     * @returns Operation identifier
     */
    startMove(request: NativeRemoteMoveRequest): Promise<string>;

    /**
     * Starts a remote copy operation
     *
     * @param request.apiUrl API base URL
     * @param request.accessToken Access token
     * @param request.notificationTexts Operation notification texts
     * @param request.remoteDir Remote directory
     * @param request.destination Destination directory
     * @param request.entries Entries to copy
     * @returns Operation identifier
     */
    startCopy(request: NativeRemoteCopyRequest): Promise<string>;

    /**
     * Cancels an operation
     *
     * @param id Operation identifier
     */
    cancel(id: string): void;

    /**
     * Returns persisted operations
     *
     * @returns File operation snapshots
     */
    listOperations(): Promise<FileOperationSnapshot[]>;

    /** Clears completed operations */
    clearSettled(): void;

    /**
     * Adds an operation change listener
     *
     * @param listener Operation listener
     * @returns Listener cleanup
     */
    addChangeListener(listener: (operation: FileOperationSnapshot) => void): () => void;
}
