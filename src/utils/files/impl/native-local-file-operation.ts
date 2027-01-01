import { NativeEventEmitter, NativeModules } from "react-native";
import type {
    FileOperationSnapshot,
    NativeLocalFileOperationModule,
    NativeLocalCopyMoveRequest,
    NativeLocalImmediateMkdirRequest,
    NativeLocalImmediateRenameRequest,
    NativeLocalDeleteRequest,
    NativeLocalMkdirRequest,
    NativeLocalRenameRequest,
    NativeLocalExtractRequest
} from "../../../types/file-operations";
import type LocalFileOperation from "../local-file-operation";
import type { NativeStorageVolumeModule, StorageRoot, StorageRootNames } from "../../../types/files";

/**
 * Provides background local file operations through Android
 *
 * @author HattoriHanzo-Ronin
 */
export default class NativeLocalFileOperation implements LocalFileOperation {
    private readonly module = NativeModules.FileOperation as NativeLocalFileOperationModule;
    private readonly eventEmitter = new NativeEventEmitter(NativeModules.FileOperation);
    private readonly storageVolume = NativeModules.StorageVolume as NativeStorageVolumeModule;
    private readonly storageVolumeEmitter = new NativeEventEmitter(NativeModules.StorageVolume);
    private readonly storageRootNames: StorageRootNames;
    private readonly root: StorageRoot;

    constructor(storageRootNames: StorageRootNames) {
        this.storageRootNames = storageRootNames;
        this.root = {
            id: "internal",
            name: storageRootNames.internal,
            path: this.storageVolume.internalRootPath,
            type: "INTERNAL"
        };
    }

    getInternalRoot() {
        return this.root;
    }

    async getExternalRoots() {
        return this.storageVolume.getExternalRoots(this.storageRootNames.external);
    }

    addStorageRootsChangeListener(listener: (roots: StorageRoot[]) => void) {
        const subscription = this.storageVolumeEmitter.addListener("StorageVolumesChanged", (roots) => {
            return listener(roots as unknown as StorageRoot[]);
        });
        return () => subscription.remove();
    }

    async readDir(path: string) {
        const entries = await this.module.readDir(path);
        return entries.map(({ isDirectory, mtime, name, path: entryPath, size }) => {
            return {
                name,
                path: entryPath,
                size,
                ...(mtime > 0 ? { mtime: new Date(mtime) } : {}),
                isDirectory: () => isDirectory
            };
        });
    }

    async tryCreateDirectory(params: NativeLocalImmediateMkdirRequest) {
        return this.module.tryLocalMkdir(params.destination, params.name);
    }

    async tryRename(params: NativeLocalImmediateRenameRequest) {
        return this.module.tryLocalRename(params.source, params.name);
    }

    async createDirectory(request: NativeLocalMkdirRequest) {
        return this.module.startLocalMkdir(request);
    }

    async rename(request: NativeLocalRenameRequest) {
        return this.module.startLocalRename(request);
    }

    async startCopy(request: NativeLocalCopyMoveRequest) {
        return this.module.startLocalCopy(request);
    }

    async startMove(request: NativeLocalCopyMoveRequest) {
        return this.module.startLocalMove(request);
    }

    async startDelete(request: NativeLocalDeleteRequest) {
        return this.module.startLocalDelete(request);
    }

    async startExtract(request: NativeLocalExtractRequest) {
        return this.module.startLocalExtract(request);
    }

    async openFile(path: string) {
        await NativeModules.FileOpener.openFile(path);
    }

    cancel(id: string) {
        this.module.cancel(id);
    }

    async listOperations() {
        return JSON.parse(await this.module.listOperations()) as FileOperationSnapshot[];
    }

    addChangeListener(listener: (operation: FileOperationSnapshot) => void) {
        const subscription = this.eventEmitter.addListener("FileOperationChanged", (operation) => {
            return listener(operation as unknown as FileOperationSnapshot);
        });
        return () => subscription.remove();
    }
}
