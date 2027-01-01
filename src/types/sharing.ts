/** A file received from another application */
export interface SharedFile {
    id: string;
    name: string;
    path: string | null;
    status: "PREPARING" | "READY" | "ERROR";
}

export interface NativeSharingModule {
    share(paths: string[]): Promise<void>;
    getReceivedFiles(): Promise<SharedFile[]>;
    cleanupReceivedFiles(paths: string[]): Promise<void>;
}
