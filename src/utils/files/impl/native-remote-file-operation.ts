import { NativeEventEmitter, NativeModules } from "react-native";
import type {
    FileOperationSnapshot,
    NativeRemoteFileOperationModule,
    NativeDownloadRequest,
    NativeRemoteDeleteRequest,
    NativeRemoteCopyRequest,
    NativeRemoteMoveRequest,
    NativeRemoteMkdirRequest,
    NativeRemoteRenameRequest,
    NativeUploadRequest
} from "../../../types/file-operations";
import type RemoteFileOperation from "../remote-file-operation";

/**
 * Provides background remote file operations through Android
 *
 * @author HattoriHanzo-Ronin
 */
export default class NativeRemoteFileOperation implements RemoteFileOperation {
    private readonly module = NativeModules.FileOperation as NativeRemoteFileOperationModule;
    private readonly eventEmitter = new NativeEventEmitter(NativeModules.FileOperation);

    async startUpload(request: NativeUploadRequest) {
        return this.module.startUpload(request);
    }

    async startDownload(request: NativeDownloadRequest) {
        return this.module.startDownload(request);
    }

    async startDelete(request: NativeRemoteDeleteRequest) {
        return this.module.startRemoteDelete(request);
    }

    async startMkdir(request: NativeRemoteMkdirRequest) {
        return this.module.startRemoteMkdir(request);
    }

    async startRename(request: NativeRemoteRenameRequest) {
        return this.module.startRemoteRename(request);
    }

    async startMove(request: NativeRemoteMoveRequest) {
        return this.module.startRemoteMove(request);
    }

    async startCopy(request: NativeRemoteCopyRequest) {
        return this.module.startRemoteCopy(request);
    }

    cancel(id: string) {
        this.module.cancel(id);
    }

    async listOperations() {
        return JSON.parse(await this.module.listOperations()) as FileOperationSnapshot[];
    }

    clearSettled() {
        this.module.clearSettled();
    }

    addChangeListener(listener: (operation: FileOperationSnapshot) => void) {
        const subscription = this.eventEmitter.addListener("FileOperationChanged", (operation) => {
            return listener(operation as unknown as FileOperationSnapshot);
        });
        return () => subscription.remove();
    }
}
