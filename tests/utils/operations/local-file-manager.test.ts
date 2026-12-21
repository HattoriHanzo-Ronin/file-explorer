import { FILE_OPERATION_NOTIFICATION_TEXTS } from "../../../src/constants/file-operations";
import LocalFileManager from "../../../src/utils/operations/local-file-manager";
import type { FileOperationSnapshot } from "../../../src/types/file-operations";

function createManager() {
    let listener!: (operation: FileOperationSnapshot) => void;
    const localFileOperation = {
        readDir: jest.fn(),
        tryCreateDirectory: jest.fn(),
        tryRename: jest.fn(),
        createDirectory: jest.fn(),
        rename: jest.fn(),
        addChangeListener: jest.fn((callback) => {
            listener = callback;
            return jest.fn();
        }),
        listOperations: jest.fn(),
        startDelete: jest.fn(),
        startExtract: jest.fn(),
        startCopy: jest.fn(),
        startMove: jest.fn(),
        cancel: jest.fn(),
        openFile: jest.fn()
    };
    const permission = {
        ensureNotificationPermission: jest.fn().mockResolvedValue(true),
        ensureStoragePermission: jest.fn()
    };
    return {
        listener: () => listener,
        localFileOperation,
        manager: new LocalFileManager(localFileOperation as never, permission as never)
    };
}

describe("LocalFileManager", () => {
    it.each(["copy", "move"] as const)("preserves the storage full error after a local %s fails", async (operation) => {
        const { listener, localFileOperation, manager } = createManager();
        const error = { code: "LOCAL_STORAGE_FULL", message: FILE_OPERATION_NOTIFICATION_TEXTS.insufficientSpace };
        const start = operation === "copy" ? localFileOperation.startCopy : localFileOperation.startMove;
        start.mockImplementation(async () => {
            void Promise.resolve().then(() => {
                listener()({
                    id: "full-storage",
                    operation: operation === "copy" ? "LOCAL_COPY" : "LOCAL_MOVE",
                    status: "FAILED",
                    bytesTransferred: 0,
                    totalBytes: 1024,
                    revision: 1,
                    remoteDir: "",
                    destinationDir: "",
                    localDir: "/storage/destination",
                    error
                });
            });
            return "full-storage";
        });
        await expect(
            manager[operation]({
                items: [{ path: "/storage/source.txt", type: "file" }],
                destination: "/storage/destination"
            })
        ).resolves.toEqual({ success: false, error });
    });

    it("lists a directory and stores its version", async () => {
        const { localFileOperation, manager } = createManager();
        localFileOperation.readDir.mockResolvedValue([
            { name: "a.txt", path: "/storage/a.txt", size: 1, isDirectory: () => false }
        ]);
        const result = await manager.dir({ rootPath: "/storage", path: " " });
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.entries).toHaveLength(1);
            expect(LocalFileManager.localVersion).toBe(result.data.version);
        }
        expect(localFileOperation.readDir).toHaveBeenCalledWith("/storage");
    });

    it("hides protected Android directories from the listing", async () => {
        const { localFileOperation, manager } = createManager();
        localFileOperation.readDir.mockResolvedValue([
            { name: "data", path: "/storage/Android/data", size: 0, isDirectory: () => true },
            { name: "obb", path: "/storage/Android/obb", size: 0, isDirectory: () => true },
            { name: "media", path: "/storage/Android/media", size: 0, isDirectory: () => true }
        ]);
        await expect(manager.dir({ rootPath: "/storage", path: "Android" })).resolves.toMatchObject({
            success: true,
            data: { entries: [{ name: "media" }] }
        });
    });

    it("creates a non-colliding directory name", async () => {
        const { localFileOperation, manager } = createManager();
        localFileOperation.tryCreateDirectory.mockResolvedValue(true);
        localFileOperation.readDir.mockResolvedValue([]);
        await expect(manager.createDirectory({ rootPath: "/storage", dir: "docs", name: "Report" })).resolves.toEqual({
            success: true,
            data: [{ path: "/storage/docs", entries: [] }]
        });
        expect(localFileOperation.tryCreateDirectory).toHaveBeenCalledWith({
            destination: "/storage/docs",
            name: "Report"
        });
        expect(localFileOperation.createDirectory).not.toHaveBeenCalled();
    });

    it("starts a foreground operation when creating a directory is blocked", async () => {
        const { listener, localFileOperation, manager } = createManager();
        localFileOperation.readDir.mockResolvedValue([]);
        localFileOperation.tryCreateDirectory.mockResolvedValue(false);
        localFileOperation.createDirectory.mockImplementation(async () => {
            void Promise.resolve().then(() => {
                return listener()({
                    id: "mkdir-1",
                    operation: "LOCAL_MKDIR",
                    status: "COMPLETED",
                    bytesTransferred: 0,
                    totalBytes: 0,
                    revision: 1,
                    remoteDir: "",
                    destinationDir: "",
                    localDir: "/storage/docs"
                });
            });
            return "mkdir-1";
        });
        await expect(manager.createDirectory({ rootPath: "/storage", dir: "docs", name: "Report" })).resolves.toEqual({
            success: true,
            data: [{ path: "/storage/docs", entries: [] }]
        });
        expect(localFileOperation.createDirectory).toHaveBeenCalledTimes(1);
    });

    it("rejects invalid names and unchanged renames before starting an operation", async () => {
        const { localFileOperation, manager } = createManager();
        const invalid = await manager.createDirectory({ rootPath: "/storage", dir: " ", name: "bad/name" });
        const unchanged = await manager.rename({
            entry: { path: "/storage/report.txt", type: "file" },
            name: " report.txt "
        });
        expect(invalid.success).toBe(false);
        expect(unchanged.success).toBe(false);
        if (!invalid.success && !unchanged.success) {
            expect(invalid.error.details?.[0].field).toBe("name");
            expect(unchanged.error.details?.[0].field).toBe("newName");
        }
        expect(localFileOperation.tryCreateDirectory).not.toHaveBeenCalled();
        expect(localFileOperation.tryRename).not.toHaveBeenCalled();
    });

    it("rejects unsupported archive formats before starting a native operation", async () => {
        const { localFileOperation, manager } = createManager();
        await expect(manager.extract({ rootPath: "/storage", dir: " ", name: "archive.rar" })).resolves.toEqual({
            success: false,
            error: { code: "ARCHIVE_FORMAT_NOT_SUPPORTED", message: "Formato de archivo no compatible" }
        });
        expect(localFileOperation.startExtract).not.toHaveBeenCalled();
    });

    it("waits for a native delete completion", async () => {
        const { listener, localFileOperation, manager } = createManager();
        localFileOperation.readDir.mockResolvedValue([]);
        listener()({
            id: "download-1",
            operation: "DOWNLOAD",
            status: "RUNNING",
            bytesTransferred: 0,
            totalBytes: 1,
            revision: 1,
            remoteDir: "",
            destinationDir: "",
            localDir: "/storage/docs"
        });
        localFileOperation.startDelete.mockImplementation(async () => {
            void Promise.resolve().then(() => {
                return listener()({
                    id: "delete-1",
                    operation: "LOCAL_DELETE",
                    status: "COMPLETED",
                    bytesTransferred: 1,
                    totalBytes: 1,
                    revision: 1,
                    remoteDir: "",
                    destinationDir: "",
                    localDir: "/storage/docs"
                });
            });
            return "delete-1";
        });
        await expect(manager.delete([{ path: "/storage/docs/a.txt", type: "file" }])).resolves.toEqual({
            success: true,
            data: [{ path: "/storage/docs", entries: [] }]
        });
        expect(localFileOperation.readDir).toHaveBeenCalledWith("/storage/docs");
        localFileOperation.readDir.mockClear();
        await manager.getVersion({ rootPath: "/storage", path: "docs" });
        expect(localFileOperation.readDir).not.toHaveBeenCalled();
    });
});
