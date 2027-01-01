import { NativeEventEmitter, NativeModules } from "react-native";
import type { NativeSharingModule, SharedFile } from "../../../types/sharing";
import type Sharing from "../sharing";

/**
 * Android sharing implementation
 *
 * @author HattoriHanzo-Ronin
 */
export default class NativeSharing implements Sharing {
    private readonly module = NativeModules.Sharing as NativeSharingModule;
    private readonly eventEmitter = new NativeEventEmitter(NativeModules.Sharing);

    async share(paths: string[]) {
        await this.module.share(paths);
    }

    async getReceivedFiles() {
        return this.module.getReceivedFiles();
    }

    async cleanupReceivedFiles(paths: string[]) {
        await this.module.cleanupReceivedFiles(paths);
    }

    addReceivedFilesListener(listener: (files: SharedFile[]) => void) {
        const subscription = this.eventEmitter.addListener("SharedFilesReceived", (files) => {
            return listener(files as SharedFile[]);
        });
        return () => subscription.remove();
    }

    addErrorListener(listener: () => void) {
        const subscription = this.eventEmitter.addListener("SharedFilesError", listener);
        return () => subscription.remove();
    }
}
