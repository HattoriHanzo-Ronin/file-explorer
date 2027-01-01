import type {
    FileOperationSnapshot,
    NativeLocalCopyMoveRequest,
    NativeLocalImmediateMkdirRequest,
    NativeLocalImmediateRenameRequest,
    NativeLocalDeleteRequest,
    NativeLocalMkdirRequest,
    NativeLocalRenameRequest,
    NativeLocalExtractRequest
} from "../../types/file-operations";
import type { FileSystemEntry, StorageRoot } from "../../types/files";

/**
 * Local background file operation contract
 *
 * @author HattoriHanzo-Ronin
 */
export default interface LocalFileOperation {
    /**
     * Returns the internal storage root
     *
     * @returns Internal storage root
     */
    getInternalRoot(): StorageRoot;

    /**
     * Returns mounted removable storage roots
     *
     * @returns Mounted storage roots
     */
    getExternalRoots(): Promise<StorageRoot[]>;

    /**
     * Adds a removable storage change listener
     *
     * @param listener Storage roots change listener
     * @returns Listener cleanup
     */
    addStorageRootsChangeListener(listener: (roots: StorageRoot[]) => void): () => void;

    /**
     * Returns the entries in a local directory
     *
     * @param path Directory path
     * @returns Directory entries
     */
    readDir(path: string): Promise<FileSystemEntry[]>;

    /**
     * Creates a directory immediately if its path is available
     *
     * @param params.destination Parent directory
     * @param params.name Directory name
     * @returns Whether the operation was executed
     */
    tryCreateDirectory(params: NativeLocalImmediateMkdirRequest): Promise<boolean>;

    /**
     * Renames an entry immediately if its path is available
     *
     * @param params.source Entry path
     * @param params.name New name
     * @returns Whether the operation was executed
     */
    tryRename(params: NativeLocalImmediateRenameRequest): Promise<boolean>;

    /**
     * Creates a uniquely named directory
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.destination Parent directory
     * @param request.name Directory name
     * @returns Operation identifier
     */
    createDirectory(request: NativeLocalMkdirRequest): Promise<string>;

    /**
     * Renames an entry to a uniquely named destination
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.source Entry path
     * @param request.name New name
     * @returns Operation identifier
     */
    rename(request: NativeLocalRenameRequest): Promise<string>;

    /**
     * Starts a local copy operation
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.sources Source paths
     * @param request.destination Destination directory
     * @returns Operation identifier
     */
    startCopy(request: NativeLocalCopyMoveRequest): Promise<string>;

    /**
     * Starts a local move operation
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.sources Source paths
     * @param request.destination Destination directory
     * @returns Operation identifier
     */
    startMove(request: NativeLocalCopyMoveRequest): Promise<string>;

    /**
     * Starts a local delete operation
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.sources Source paths
     * @param request.destination Affected directory
     * @returns Operation identifier
     */
    startDelete(request: NativeLocalDeleteRequest): Promise<string>;

    /**
     * Starts a local archive extraction
     *
     * @param request.notificationTexts Operation notification texts
     * @param request.source Archive path
     * @param request.destination Destination directory
     * @returns Operation identifier
     */
    startExtract(request: NativeLocalExtractRequest): Promise<string>;

    /**
     * Opens a local file
     *
     * @param path File path
     */
    openFile(path: string): Promise<void>;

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

    /**
     * Adds an operation change listener
     *
     * @param listener Operation listener
     * @returns Listener cleanup
     */
    addChangeListener(listener: (operation: FileOperationSnapshot) => void): () => void;
}
