import type {
    FILE_OPERATION_COMPLETED_MESSAGES,
    FILE_OPERATION_NOTIFICATION_TEXTS
} from "../constants/file-operations";
import type { FtpEntry, FtpEntryType } from "./ftp";
import type { EntryType, LocalModifyElement, NativeFileSystemEntry } from "./files";
import type { ApiError } from "./api-error";

export type FileOperationType = keyof typeof FILE_OPERATION_COMPLETED_MESSAGES;
export type FileOperationStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED" | "INTERRUPTED";

/** Local or FTP entry selected for an operation */
export interface FileOperationSelection {
    path: string;
    type: EntryType | FtpEntryType;
}

export type FileOperationNotificationTexts = Record<keyof typeof FILE_OPERATION_NOTIFICATION_TEXTS, string>;

/** Updated contents and version of a remote directory */
export interface RemoteDirectoryOperationResult {
    entries: FtpEntry[];
    version: string;
}

/** Updated origin and destination directories after a move */
export interface RemoteMoveOperationResult {
    origin: RemoteDirectoryOperationResult;
    destination: RemoteDirectoryOperationResult;
}

/** Persisted state and progress of a native file operation */
export interface FileOperationSnapshot {
    id: string;
    operation: FileOperationType;
    status: FileOperationStatus;
    bytesTransferred: number;
    totalBytes: number;
    revision: number;
    error?: ApiError;
    result?: RemoteDirectoryOperationResult | RemoteMoveOperationResult;
    remoteDir: string;
    destinationDir: string;
    localDir: string;
}

interface NativeRemoteRequest {
    apiUrl: string;
    accessToken: string;
    notificationTexts: FileOperationNotificationTexts;
    remoteDir?: string;
}

export interface UploadOperationRequest {
    items: LocalModifyElement[];
    remoteDir: string;
}

export interface DownloadOperationRequest {
    items: FileOperationSelection[];
    remoteDir: string;
    localRoot: string;
    localDir: string;
}

export interface NativeLocalImmediateMkdirRequest {
    destination: string;
    name: string;
}

export interface NativeLocalImmediateRenameRequest {
    source: string;
    name: string;
}

export interface NativeUploadRequest extends NativeRemoteRequest {
    entries: LocalModifyElement[];
}

export interface NativeDownloadRequest extends NativeRemoteRequest {
    destination: string;
    entries: FtpEntry[];
}

export interface NativeRemoteMkdirRequest extends NativeRemoteRequest {
    name: string;
}

export interface NativeRemoteRenameRequest extends NativeRemoteRequest {
    entry: FtpEntry;
    newName: string;
}

export interface NativeRemoteDeleteRequest extends NativeRemoteRequest {
    entries: FtpEntry[];
}

export interface NativeRemoteMoveRequest extends NativeRemoteRequest {
    destination: string;
    entries: FtpEntry[];
}

export type NativeRemoteCopyRequest = NativeRemoteMoveRequest;

interface NativeLocalRequest {
    notificationTexts: FileOperationNotificationTexts;
    sources: string[];
}

export interface NativeLocalCopyMoveRequest extends NativeLocalRequest {
    destination: string;
}

export interface NativeLocalDeleteRequest extends NativeLocalRequest {
    destination: string;
}

export interface NativeLocalExtractRequest {
    notificationTexts: FileOperationNotificationTexts;
    source: string;
    destination: string;
}

export interface NativeLocalMkdirRequest {
    notificationTexts: FileOperationNotificationTexts;
    destination: string;
    name: string;
}

export interface NativeLocalRenameRequest {
    notificationTexts: FileOperationNotificationTexts;
    source: string;
    name: string;
}

export interface NativeLocalFileOperationModule {
    readDir(path: string): Promise<NativeFileSystemEntry[]>;
    tryLocalMkdir(destination: string, name: string): Promise<boolean>;
    tryLocalRename(source: string, name: string): Promise<boolean>;
    startLocalMkdir(request: NativeLocalMkdirRequest): Promise<string>;
    startLocalRename(request: NativeLocalRenameRequest): Promise<string>;
    startLocalCopy(request: NativeLocalCopyMoveRequest): Promise<string>;
    startLocalMove(request: NativeLocalCopyMoveRequest): Promise<string>;
    startLocalDelete(request: NativeLocalDeleteRequest): Promise<string>;
    startLocalExtract(request: NativeLocalExtractRequest): Promise<string>;
    cancel(id: string): void;
    listOperations(): Promise<string>;
}

export interface NativeRemoteFileOperationModule {
    startUpload(request: NativeUploadRequest): Promise<string>;
    startDownload(request: NativeDownloadRequest): Promise<string>;
    startRemoteDelete(request: NativeRemoteDeleteRequest): Promise<string>;
    startRemoteMkdir(request: NativeRemoteMkdirRequest): Promise<string>;
    startRemoteRename(request: NativeRemoteRenameRequest): Promise<string>;
    startRemoteMove(request: NativeRemoteMoveRequest): Promise<string>;
    startRemoteCopy(request: NativeRemoteCopyRequest): Promise<string>;
    cancel(id: string): void;
    listOperations(): Promise<string>;
    clearSettled(): void;
}
