import type { SharedFile } from "../../types/sharing";

/**
 * Shares files with external applications and receives shared files
 *
 * @author HattoriHanzo-Ronin
 */
export default interface Sharing {
    /**
     * Shares local files with external applications
     *
     * @param paths Local file paths
     */
    share(paths: string[]): Promise<void>;

    /**
     * Returns files received before JavaScript was ready
     *
     * @returns Received files
     */
    getReceivedFiles(): Promise<SharedFile[]>;

    /**
     * Deletes temporary files received from other applications
     *
     * @param paths Received file paths
     */
    cleanupReceivedFiles(paths: string[]): Promise<void>;

    /**
     * Adds a listener for files received while the app is active
     *
     * @param listener Received files listener
     * @returns Listener cleanup
     */
    addReceivedFilesListener(listener: (files: SharedFile[]) => void): () => void;

    /**
     * Adds a listener for errors receiving shared files
     *
     * @param listener Sharing error listener
     * @returns Listener cleanup
     */
    addErrorListener(listener: () => void): () => void;
}
