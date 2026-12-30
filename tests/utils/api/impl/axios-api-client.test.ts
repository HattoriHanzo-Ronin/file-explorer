import axios, { isAxiosError } from "axios";
import { waitFor } from "@testing-library/react-native";
import AxiosApiClient from "../../../../src/utils/api/impl/axios-api-client";

jest.mock("axios");

const API_URL = "https://api.example.test";
const ENTRIES = [{ name: "photo.jpg", type: "FILE" as const }];
const SOCKET_SESSION = { id: "socket-1", expiresAt: "2026-10-28T20:00:00.000Z" };

class MockWebSocket {
    static OPEN = 1;
    static AUTO_OPEN = true;
    static INSTANCES: MockWebSocket[] = [];
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onopen: (() => void) | null = null;
    readyState = MockWebSocket.OPEN;
    send = jest.fn();
    readonly url: string;
    close = jest.fn(() => {
        this.onclose?.();
    });

    constructor(url: string) {
        this.url = url;
        MockWebSocket.INSTANCES.push(this);
        if (MockWebSocket.AUTO_OPEN) {
            void Promise.resolve().then(() => this.onopen?.());
        }
    }
}

function createApiClient() {
    const remoteFileManager = {
        restore: jest.fn(),
        clearSettled: jest.fn(),
        upload: jest.fn(),
        download: jest.fn(),
        createDirectory: jest.fn(),
        rename: jest.fn(),
        isRemoteDirectoryBusy: jest.fn(),
        move: jest.fn(),
        copy: jest.fn(),
        delete: jest.fn()
    };
    const storage = { get: jest.fn() };
    return {
        apiClient: new AxiosApiClient({
            remoteFileManager: remoteFileManager as never,
            storage: storage as never,
            apiUrl: API_URL,
            httpClient: axios
        }),
        remoteFileManager,
        storage
    };
}

describe("AxiosApiClient", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(isAxiosError).mockReturnValue(false);
        MockWebSocket.AUTO_OPEN = true;
        MockWebSocket.INSTANCES = [];
        globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    });

    it("subscribes to FTP notifications and publishes changed directories", async () => {
        const { apiClient, storage } = createApiClient();
        const listener = jest.fn();
        apiClient.addFtpChangeListener(listener);
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        await apiClient.refreshSocketSession();
        await Promise.resolve();
        expect(MockWebSocket.INSTANCES[0].url).toBe("wss://api.example.test/events/socket-1");
        expect(MockWebSocket.INSTANCES[0].send).toHaveBeenCalledWith(
            JSON.stringify({ accessToken: "access-token", entities: ["ftp"] })
        );
        MockWebSocket.INSTANCES[0].onmessage?.({ data: JSON.stringify({ entity: "ftp", dir: "docs", version: "3" }) });
        expect(listener).toHaveBeenCalledWith({ entity: "ftp", dir: "docs", version: "3" });
        MockWebSocket.INSTANCES[0].onmessage?.({ data: JSON.stringify({ entity: "ftp", dir: " ", version: "4" }) });
        expect(listener).toHaveBeenCalledWith({ entity: "ftp", dir: " ", version: "4" });
    });

    it.each([
        null,
        42,
        "ignored",
        [],
        { entity: "local", dir: " ", version: "2" },
        { entity: "ftp", dir: 7, version: "2" },
        { entity: "ftp", dir: " ", version: 2 }
    ])("ignores invalid socket notifications: %j", async (notification) => {
        const { apiClient, storage } = createApiClient();
        const listener = jest.fn();
        apiClient.addFtpChangeListener(listener);
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        await apiClient.refreshSocketSession();
        MockWebSocket.INSTANCES[0].onmessage?.({ data: JSON.stringify(notification) });
        expect(listener).not.toHaveBeenCalled();
    });

    it("closes the socket when it becomes inactive", async () => {
        const { apiClient, storage } = createApiClient();
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        await apiClient.refreshSocketSession();
        apiClient.suspendSocketSession();
        expect(MockWebSocket.INSTANCES[0].close).toHaveBeenCalled();
    });

    it("ignores queued events from a socket after suspension", async () => {
        const { apiClient, storage } = createApiClient();
        const listener = jest.fn();
        apiClient.addFtpChangeListener(listener);
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });

        await apiClient.refreshSocketSession();
        const [previous] = MockWebSocket.INSTANCES;
        previous.close.mockImplementation(() => undefined);
        apiClient.suspendSocketSession();
        await apiClient.refreshSocketSession();
        const [, current] = MockWebSocket.INSTANCES;

        previous.onopen?.();
        previous.onmessage?.({ data: JSON.stringify({ code: "INVALID_TOKEN" }) });
        previous.onclose?.();

        expect(previous.send).toHaveBeenCalledTimes(1);
        expect(current.close).not.toHaveBeenCalled();
        current.onmessage?.({ data: JSON.stringify({ entity: "ftp", dir: "docs", version: "3" }) });
        expect(listener).toHaveBeenCalledWith({ entity: "ftp", dir: "docs", version: "3" });
    });

    it("does not open a socket when the app becomes inactive during session creation", async () => {
        const { apiClient, storage } = createApiClient();
        storage.get.mockResolvedValue("access-token");
        let resolveRequest: ((response: { data: typeof SOCKET_SESSION }) => void) | undefined;
        jest.mocked(axios.post).mockReturnValue(
            new Promise((resolve) => {
                resolveRequest = resolve;
            })
        );

        const refresh = apiClient.refreshSocketSession();
        apiClient.suspendSocketSession();
        resolveRequest?.({ data: SOCKET_SESSION });
        await refresh;
        await Promise.resolve();

        expect(MockWebSocket.INSTANCES).toHaveLength(0);
    });

    it("does not open a socket when the app becomes inactive while reading the token", async () => {
        const { apiClient, storage } = createApiClient();
        let resolveToken: ((token: string) => void) | undefined;
        storage.get.mockReturnValue(
            new Promise((resolve) => {
                resolveToken = resolve;
            })
        );
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });

        const refresh = apiClient.refreshSocketSession();
        await waitFor(() => expect(storage.get).toHaveBeenCalled());
        apiClient.suspendSocketSession();
        resolveToken?.("access-token");
        await refresh;

        expect(MockWebSocket.INSTANCES).toHaveLength(0);
    });

    it("opens the socket when the app resumes before session creation finishes", async () => {
        const { apiClient, storage } = createApiClient();
        storage.get.mockResolvedValue("access-token");
        let resolveRequest: ((response: { data: typeof SOCKET_SESSION }) => void) | undefined;
        jest.mocked(axios.post).mockReturnValue(
            new Promise((resolve) => {
                resolveRequest = resolve;
            })
        );

        const first = apiClient.refreshSocketSession();
        apiClient.suspendSocketSession();
        const resumed = apiClient.refreshSocketSession();
        resolveRequest?.({ data: SOCKET_SESSION });
        await Promise.all([first, resumed]);
        await Promise.resolve();

        expect(MockWebSocket.INSTANCES).toHaveLength(1);
    });

    it("does not open an outdated connection after a quick resume", async () => {
        const { apiClient, storage } = createApiClient();
        let resolveOldToken: ((token: string) => void) | undefined;
        storage.get
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveOldToken = resolve;
                })
            )
            .mockResolvedValueOnce("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });

        const refresh = apiClient.refreshSocketSession();
        await waitFor(() => expect(storage.get).toHaveBeenCalled());
        apiClient.suspendSocketSession();
        const resumed = apiClient.refreshSocketSession();
        resolveOldToken?.("access-token");
        await Promise.all([refresh, resumed]);

        expect(MockWebSocket.INSTANCES).toHaveLength(1);
    });

    it("ignores FTP notifications while the directory is being modified", async () => {
        const { apiClient, remoteFileManager, storage } = createApiClient();
        const listener = jest.fn();
        apiClient.addFtpChangeListener(listener);
        storage.get.mockResolvedValue("access-token");
        remoteFileManager.isRemoteDirectoryBusy.mockReturnValue(true);
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        await apiClient.refreshSocketSession();
        await Promise.resolve();
        MockWebSocket.INSTANCES[0].onmessage?.({ data: JSON.stringify({ entity: "ftp", dir: "docs", version: "3" }) });
        expect(listener).not.toHaveBeenCalled();
    });

    it("requests session renewal after a socket subscription is rejected", async () => {
        const { apiClient, storage } = createApiClient();
        const reconnect = jest.fn();
        apiClient.addSocketReconnectListener(reconnect);
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        await apiClient.refreshSocketSession();
        MockWebSocket.INSTANCES[0].onmessage?.({
            data: JSON.stringify({ code: "INVALID_TOKEN", message: "Sesión no válida" })
        });
        expect(axios.post).toHaveBeenCalledTimes(1);
        expect(reconnect).toHaveBeenCalledTimes(1);
    });

    it("creates a socket session when its renewal fails", async () => {
        const { apiClient, storage } = createApiClient();
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post)
            .mockResolvedValueOnce({ data: SOCKET_SESSION })
            .mockRejectedValueOnce({ code: "SOCKET_SESSION_NOT_FOUND", message: "No existe" })
            .mockResolvedValueOnce({ data: { ...SOCKET_SESSION, id: "socket-2" } });
        await apiClient.refreshSocketSession();
        await apiClient.refreshSocketSession();
        expect(axios.post).toHaveBeenLastCalledWith(`${API_URL}/socket-sessions`);
        expect(MockWebSocket.INSTANCES[1].url).toBe("wss://api.example.test/events/socket-2");
    });

    it("reports a failed handshake and preserves the session for reconnection", async () => {
        const { apiClient, storage } = createApiClient();
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        MockWebSocket.AUTO_OPEN = false;
        const refresh = apiClient.refreshSocketSession();
        await waitFor(() => expect(MockWebSocket.INSTANCES).toHaveLength(1));
        MockWebSocket.INSTANCES[0].onerror?.();
        await expect(refresh).resolves.toMatchObject({ success: false });
        expect(axios.post).toHaveBeenCalledTimes(1);
        expect(MockWebSocket.INSTANCES).toHaveLength(1);
        MockWebSocket.AUTO_OPEN = true;
        await apiClient.refreshSocketSession();
        expect(axios.post).toHaveBeenCalledTimes(2);
        expect(MockWebSocket.INSTANCES).toHaveLength(2);
    });

    it("settles a pending handshake when suspended without waiting for a close event", async () => {
        const { apiClient, storage } = createApiClient();
        const reconnect = jest.fn();
        apiClient.addSocketReconnectListener(reconnect);
        storage.get.mockResolvedValue("access-token");
        jest.mocked(axios.post).mockResolvedValue({ data: SOCKET_SESSION });
        MockWebSocket.AUTO_OPEN = false;
        const refresh = apiClient.refreshSocketSession();
        await waitFor(() => expect(MockWebSocket.INSTANCES).toHaveLength(1));
        MockWebSocket.INSTANCES[0].close.mockImplementation(() => undefined);
        apiClient.suspendSocketSession();
        await expect(refresh).resolves.toMatchObject({ success: false });
        expect(reconnect).not.toHaveBeenCalled();
        MockWebSocket.AUTO_OPEN = true;
        await expect(apiClient.refreshSocketSession()).resolves.toMatchObject({ success: true });
        expect(MockWebSocket.INSTANCES).toHaveLength(2);
    });

    it("shares a socket session refresh already in progress", async () => {
        const { apiClient } = createApiClient();
        let resolveRequest: ((response: { data: typeof SOCKET_SESSION }) => void) | undefined;
        jest.mocked(axios.post).mockReturnValue(
            new Promise((resolve) => {
                resolveRequest = resolve;
            })
        );
        const first = apiClient.refreshSocketSession();
        const second = apiClient.refreshSocketSession();
        expect(axios.post).toHaveBeenCalledTimes(1);
        resolveRequest?.({ data: SOCKET_SESSION });
        await Promise.all([first, second]);
    });

    it("lists an FTP directory", async () => {
        const { apiClient } = createApiClient();
        jest.mocked(axios.get).mockResolvedValue({ data: ENTRIES, headers: { "data-version": "4" } });
        await expect(apiClient.getDirectory("pictures")).resolves.toEqual({
            success: true,
            data: { entries: ENTRIES, version: "4" }
        });
        expect(axios.get).toHaveBeenCalledWith(`${API_URL}/ftp`, { params: { dir: "pictures" } });
    });

    it.each(["image/webp", "image/webp; charset=binary"])(
        "recognizes an available WebP thumbnail with %s",
        async (contentType) => {
            const { apiClient } = createApiClient();
            jest.mocked(axios.head).mockResolvedValue({ status: 200, headers: { "content-type": contentType } });
            await expect(apiClient.getThumbnailStatus({ dir: "pictures", name: "photo.jpg" })).resolves.toEqual({
                success: true,
                data: "AVAILABLE"
            });
            expect(axios.head).toHaveBeenCalledWith(`${API_URL}/ftp/thumbnail/photo.jpg`, {
                params: { dir: "pictures" },
                validateStatus: expect.any(Function)
            });
        }
    );

    it("builds an authenticated thumbnail source only when the thumbnail is available", async () => {
        const { apiClient, storage } = createApiClient();
        jest.mocked(axios.head).mockResolvedValue({ status: 200, headers: { "content-type": "image/webp" } });
        storage.get.mockResolvedValue("access-token");
        await expect(apiClient.getThumbnail({ dir: "pictures", name: "photo.jpg" })).resolves.toEqual({
            success: true,
            data: {
                status: "AVAILABLE",
                uri: `${API_URL}/ftp/thumbnail/photo.jpg?dir=pictures`,
                headers: { Authorization: "Bearer access-token" }
            }
        });
    });

    it.each([
        { status: 204, contentType: "image/webp", expected: "UNAVAILABLE" },
        { status: 404, contentType: "image/webp", expected: "PENDING" },
        { status: 200, contentType: "application/octet-stream", expected: "UNAVAILABLE" },
        { status: 200, contentType: undefined, expected: "UNAVAILABLE" }
    ])(
        "omits the image source for thumbnail response $status / $contentType",
        async ({ status, contentType, expected }) => {
            const { apiClient, storage } = createApiClient();
            jest.mocked(axios.head).mockResolvedValue({ status, headers: { "content-type": contentType } });
            await expect(apiClient.getThumbnail({ dir: "pictures", name: "photo.jpg" })).resolves.toEqual({
                success: true,
                data: { status: expected }
            });
            expect(storage.get).not.toHaveBeenCalled();
        }
    );

    it("keeps API errors returned by Axios", async () => {
        const { apiClient } = createApiClient();
        const error = { code: "INVALID_TOKEN", message: "Sesión inválida" };
        jest.mocked(axios.get).mockRejectedValue({ response: { data: error } });
        jest.mocked(isAxiosError).mockReturnValue(true);
        await expect(apiClient.getDirectory()).resolves.toEqual({ success: false, error });
    });

    it.each(["ERR_NETWORK", "ECONNREFUSED", "ECONNABORTED"])("reports connection error %s", async (code) => {
        const { apiClient } = createApiClient();
        jest.mocked(axios.get).mockRejectedValue({ code, message: "Network Error" });
        jest.mocked(isAxiosError).mockReturnValue(true);
        await expect(apiClient.getDirectory()).resolves.toEqual({
            success: false,
            error: { code: "NETWORK_ERROR", message: "No se pudo conectar con el servidor" }
        });
    });

    it.each(["object", "text"])("preserves the SFTP error in an HTTP 503 response received as %s", async (format) => {
        const { apiClient } = createApiClient();
        const error = {
            code: "FTP_POOL_RESTORE_FAILED",
            message: "Servidor desconectado"
        };
        const data = format === "text" ? JSON.stringify(error) : error;
        jest.mocked(axios.get).mockRejectedValue({ response: { status: 503, data } });
        jest.mocked(isAxiosError).mockReturnValue(true);
        await expect(apiClient.getDirectory()).resolves.toEqual({ success: false, error });
    });

    it.each([502, 503, 504])("reports an unavailable API for an unstructured gateway response %s", async (status) => {
        const { apiClient } = createApiClient();
        const response = { status, data: "Upstream unavailable" };
        jest.mocked(axios.get).mockRejectedValue({ response });
        jest.mocked(axios.post).mockRejectedValue({ response });
        jest.mocked(isAxiosError).mockReturnValue(true);
        const unavailable = {
            success: false,
            error: { code: "NETWORK_ERROR", message: "No se pudo conectar con el servidor" }
        };
        await expect(apiClient.getDirectory()).resolves.toEqual(unavailable);
        await expect(apiClient.login({ username: "user", password: "secret" })).resolves.toEqual(unavailable);
    });

    it("uses a generic error for an unstructured HTTP 500 response", async () => {
        const { apiClient } = createApiClient();
        jest.mocked(axios.get).mockRejectedValue({ response: { status: 500, data: "Unexpected response" } });
        jest.mocked(isAxiosError).mockReturnValue(true);
        await expect(apiClient.getDirectory()).resolves.toEqual({
            success: false,
            error: { code: "FILE_OPERATION_FAILED", message: "No se pudo completar la operación" }
        });
    });

    it("preserves the API interruption and resume details returned by a native operation", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        const error = {
            code: "FTP_MOVE_INTERRUPTED",
            message: "Servidor desconectado",
            details: [{ message: "La operación se reanudará al reconectar." }]
        };
        remoteFileManager.move.mockResolvedValue({ success: false, error });
        await expect(
            apiClient.moveEntries({ dir: "source", destination: "target", entries: ENTRIES })
        ).resolves.toEqual({
            success: false,
            error
        });
    });

    it.each(["createDirectory", "rename"] as const)("updates the version from %s results", async (operation) => {
        const { apiClient, remoteFileManager } = createApiClient();
        remoteFileManager[operation].mockResolvedValue({ success: true, data: { entries: ENTRIES, version: "12" } });
        const result =
            operation === "createDirectory"
                ? await apiClient.createDirectory({ name: "folder", dir: "pictures" })
                : await apiClient.renameEntry({ entry: ENTRIES[0], newName: "new.jpg", dir: "pictures" });
        expect(result).toEqual({ success: true, data: { entries: ENTRIES, version: "12" } });
    });

    it("preserves native API errors and validation details", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        const error = {
            code: "INVALID_TOKEN",
            message: "Sesión inválida",
            details: [{ field: "name", message: "No válido" }]
        };
        remoteFileManager.createDirectory.mockResolvedValue({ success: false, error });
        await expect(apiClient.createDirectory({ name: "folder" })).resolves.toEqual({ success: false, error });
    });

    it("forwards remote names and preserves validation from the API", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        const directory = { name: "bad/name" };
        const rename = { entry: ENTRIES[0], newName: " photo.jpg " };
        const directoryError = {
            code: "VALIDATION_FAILED",
            message: "Datos no válidos",
            details: [{ field: "name", message: "Nombre no válido" }]
        };
        const renameError = {
            ...directoryError,
            details: [{ field: "newName", message: "El nombre debe cambiar" }]
        };
        remoteFileManager.createDirectory.mockResolvedValue({ success: false, error: directoryError });
        remoteFileManager.rename.mockResolvedValue({ success: false, error: renameError });

        await expect(apiClient.createDirectory(directory)).resolves.toEqual({ success: false, error: directoryError });
        await expect(apiClient.renameEntry(rename)).resolves.toEqual({ success: false, error: renameError });
        expect(remoteFileManager.createDirectory).toHaveBeenCalledWith(directory);
        expect(remoteFileManager.rename).toHaveBeenCalledWith(rename);
    });

    it("updates the version from remote move results", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        remoteFileManager.move.mockResolvedValue({
            success: true,
            data: {
                origin: { entries: [], version: "7" },
                destination: { entries: ENTRIES, version: "8" }
            }
        });
        await expect(
            apiClient.moveEntries({ dir: "source", destination: "target", entries: ENTRIES })
        ).resolves.toEqual({
            success: true,
            data: {
                origin: { entries: [], version: "7" },
                destination: { entries: ENTRIES, version: "8" }
            }
        });
    });

    it("returns API errors from remote copy", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        remoteFileManager.copy.mockResolvedValue({
            success: false,
            error: { code: "FTP_COPY_FAILED", message: "Error al copiar los archivos" }
        });

        await expect(
            apiClient.copyEntries({ dir: "source", destination: "target", entries: ENTRIES })
        ).resolves.toEqual({
            success: false,
            error: { code: "FTP_COPY_FAILED", message: "Error al copiar los archivos" }
        });
    });

    it("rejects a remote move to the source directory", async () => {
        const { apiClient, remoteFileManager } = createApiClient();
        const result = await apiClient.moveEntries({ dir: " ", destination: "", entries: ENTRIES });
        expect(result.success).toBe(false);
        expect(remoteFileManager.move).not.toHaveBeenCalled();
    });
});
