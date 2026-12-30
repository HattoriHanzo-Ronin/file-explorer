import type { AuthUser, LoginResponse, RefreshTokenRequest } from "../../../../src/types/auth";
import TokenAuthManager from "../../../../src/utils/auth/impl/token-auth-manager";
import UiUtils from "../../../../src/utils/ui-utils";
import { STORAGE_KEYS } from "../../../../src/constants/storage";

const USER: AuthUser = { id: "user-1", username: "ronin", roles: ["FTP"] };
const RESPONSE: LoginResponse = { user: USER, accessToken: "access", refreshToken: "refresh" };

function createAuthManager() {
    const setIsAuthenticated = jest.fn();
    const setUser = jest.fn();
    const apiClient = {
        login: jest.fn(),
        refreshToken: jest.fn(),
        logout: jest.fn(),
        closeSocketSession: jest.fn(),
        clearSocketSession: jest.fn(),
        setAccessToken: jest.fn()
    };
    const storage = {
        get: jest.fn(),
        set: jest.fn().mockResolvedValue(undefined),
        delete: jest.fn().mockResolvedValue(undefined)
    };
    return {
        apiClient,
        authManager: new TokenAuthManager({ setIsAuthenticated, setUser, apiClient: apiClient as never, storage }),
        setIsAuthenticated,
        setUser,
        storage
    };
}

describe("TokenAuthManager", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(UiUtils, "showMessage").mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("persists tokens and authenticates after a successful login", async () => {
        const { apiClient, authManager, setIsAuthenticated, setUser, storage } = createAuthManager();
        apiClient.login.mockResolvedValue({ success: true, data: RESPONSE });
        await expect(authManager.login({ username: "ronin", password: "secret" })).resolves.toEqual({ success: true });
        expect(storage.set).toHaveBeenCalledWith({ key: STORAGE_KEYS.accessToken, payload: "access" });
        expect(storage.set).toHaveBeenCalledWith({
            key: STORAGE_KEYS.refreshToken,
            payload: { refreshToken: "refresh" }
        });
        expect(apiClient.setAccessToken).toHaveBeenCalledWith("access");
        expect(setUser).toHaveBeenCalledWith(USER);
        expect(setIsAuthenticated).toHaveBeenCalledWith(true);
    });

    it("returns validation details without showing a message", async () => {
        const { apiClient, authManager } = createAuthManager();
        const details = [{ field: "username", message: "Obligatorio" }];
        apiClient.login.mockResolvedValue({
            success: false,
            error: { code: "VALIDATION_FAILED", message: "", details }
        });
        await expect(authManager.login({ username: "ronin", password: "secret" })).resolves.toEqual({
            success: false,
            details
        });
        expect(UiUtils.showMessage).not.toHaveBeenCalled();
    });

    it("forwards credentials to the API", async () => {
        const { apiClient, authManager } = createAuthManager();
        const credentials = { username: " ", password: "" };
        apiClient.login.mockResolvedValue({
            success: false,
            error: { code: "VALIDATION_FAILED", message: "", details: [] }
        });
        await expect(authManager.login(credentials)).resolves.toEqual({ success: false, details: [] });
        expect(apiClient.login).toHaveBeenCalledWith(credentials);
    });

    it("clears a missing persisted session", async () => {
        const { apiClient, authManager, setIsAuthenticated, setUser, storage } = createAuthManager();
        storage.get.mockResolvedValue(null);
        await expect(authManager.restoreSession()).resolves.toBe(false);
        expect(apiClient.refreshToken).not.toHaveBeenCalled();
        expect(apiClient.setAccessToken).toHaveBeenCalledWith(null);
        expect(storage.delete).not.toHaveBeenCalled();
        expect(setUser).toHaveBeenCalledWith(null);
        expect(setIsAuthenticated).toHaveBeenCalledWith(false);
    });

    it("restores a persisted refresh token", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        const refreshToken: RefreshTokenRequest = { refreshToken: "stored" };
        storage.get.mockResolvedValue(refreshToken);
        apiClient.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        await expect(authManager.restoreSession()).resolves.toBe(true);
        expect(apiClient.refreshToken).toHaveBeenCalledWith(refreshToken);
    });

    it("shares one refresh between concurrent session restorations", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        let finishRefresh!: (result: { success: true; data: LoginResponse }) => void;
        apiClient.refreshToken.mockReturnValue(
            new Promise((resolve) => {
                finishRefresh = resolve;
            })
        );
        const first = authManager.restoreSession();
        const second = authManager.restoreSession();
        await Promise.resolve();
        expect(apiClient.refreshToken).toHaveBeenCalledTimes(1);
        finishRefresh({ success: true, data: RESPONSE });
        await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
        expect(storage.delete).not.toHaveBeenCalled();
    });

    it("does not refresh again for an error from before a successful refresh", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiClient.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        const revision = authManager.getRevision();
        await expect(authManager.restoreSession(revision)).resolves.toBe(true);
        await expect(authManager.restoreSession(revision)).resolves.toBe(true);
        expect(apiClient.refreshToken).toHaveBeenCalledTimes(1);
    });

    it("finishes an automatic refresh before submitting a manual login", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        const credentials = { username: "ronin", password: "secret" };
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiClient.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        apiClient.login.mockResolvedValue({ success: true, data: { ...RESPONSE, accessToken: "manual" } });

        const refresh = authManager.restoreSession();
        const login = authManager.login(credentials);
        expect(apiClient.login).not.toHaveBeenCalled();
        await Promise.all([refresh, login]);

        expect(apiClient.login).toHaveBeenCalledWith(credentials);
        expect(storage.set.mock.calls.filter(([{ key }]) => key === STORAGE_KEYS.accessToken)).toEqual([
            [{ key: STORAGE_KEYS.accessToken, payload: "access" }],
            [{ key: STORAGE_KEYS.accessToken, payload: "manual" }]
        ]);
    });

    it("preserves a shared refresh connection error without clearing the session", async () => {
        const { apiClient, authManager, setIsAuthenticated, storage } = createAuthManager();
        apiClient.login.mockResolvedValue({ success: true, data: RESPONSE });
        await authManager.login({ username: "ronin", password: "secret" });
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        const error = { code: "NETWORK_ERROR", message: "No se pudo conectar con el servidor" };
        apiClient.refreshToken.mockResolvedValue({ success: false, error });

        const revision = authManager.getRevision();
        const results = await Promise.all([
            authManager.restoreSession(),
            authManager.restoreSessionResult(revision),
            authManager.restoreSessionResult(revision)
        ]);

        expect(results).toEqual([false, { success: false, error }, { success: false, error }]);
        expect(apiClient.refreshToken).toHaveBeenCalledTimes(1);
        expect(UiUtils.showMessage).toHaveBeenCalledTimes(1);
        expect(UiUtils.showMessage).toHaveBeenCalledWith(error);
        expect(storage.delete).not.toHaveBeenCalled();
        expect(setIsAuthenticated).not.toHaveBeenCalledWith(false);
        expect(authManager.getRevision()).toBe(revision);
    });

    it("clears a rejected refresh token without showing an invalid token message", async () => {
        const { apiClient, authManager, setIsAuthenticated, storage } = createAuthManager();
        const error = { code: "INVALID_TOKEN", message: "Token inválido" };
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiClient.refreshToken.mockResolvedValue({ success: false, error });

        await expect(authManager.restoreSessionResult()).resolves.toEqual({ success: false, error });
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
        expect(setIsAuthenticated).toHaveBeenCalledWith(false);
        expect(UiUtils.showMessage).not.toHaveBeenCalled();
    });

    it("removes both local tokens when logout overlaps a refresh already writing them", async () => {
        const { apiClient, authManager, setIsAuthenticated, storage } = createAuthManager();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiClient.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        apiClient.logout.mockResolvedValue({ success: true, data: undefined });
        let finishWrite!: () => void;
        const pendingWrite = new Promise<void>((resolve) => {
            finishWrite = resolve;
        });
        let startWrite!: () => void;
        const writeStarted = new Promise<void>((resolve) => {
            startWrite = resolve;
        });
        storage.set.mockImplementationOnce(() => {
            startWrite();
            return pendingWrite;
        });

        const sessionCleared = new Promise<boolean>((resolve) => {
            setIsAuthenticated.mockImplementationOnce(resolve);
        });
        const refresh = authManager.restoreSession();
        await writeStarted;
        const logout = authManager.logout();

        await expect(sessionCleared).resolves.toBe(false);
        expect(storage.delete).not.toHaveBeenCalled();
        finishWrite();

        await expect(refresh).resolves.toBe(false);
        await logout;
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
        expect(setIsAuthenticated).not.toHaveBeenCalledWith(true);
        expect(apiClient.setAccessToken).toHaveBeenLastCalledWith(null);
        expect(apiClient.setAccessToken).not.toHaveBeenCalledWith("access");
    });

    it("refreshes an expired access token before retrying logout", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        const refreshToken = { refreshToken: "stored" };
        storage.get
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValueOnce({ refreshToken: "renewed" });
        apiClient.logout
            .mockResolvedValueOnce({ success: false, error: { code: "INVALID_TOKEN", message: "Caducado" } })
            .mockResolvedValueOnce({ success: true, data: undefined });
        apiClient.refreshToken.mockResolvedValue({ success: true, data: { ...RESPONSE, refreshToken: "renewed" } });
        await authManager.logout();
        expect(apiClient.refreshToken).toHaveBeenCalledWith(refreshToken);
        expect(apiClient.logout).toHaveBeenNthCalledWith(2, { refreshToken: "renewed" });
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
    });

    it("does not refresh again when logout rejects the renewed access token", async () => {
        const { apiClient, authManager, storage } = createAuthManager();
        const refreshToken = { refreshToken: "stored" };
        storage.get
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValue({ refreshToken: "renewed" });
        const expired = { success: false, error: { code: "INVALID_TOKEN", message: "Caducado" } };
        apiClient.logout
            .mockResolvedValueOnce(expired)
            .mockResolvedValueOnce(expired)
            .mockResolvedValue({ success: true, data: undefined });
        apiClient.refreshToken.mockResolvedValue({ success: true, data: { ...RESPONSE, refreshToken: "renewed" } });
        await authManager.logout();
        expect(apiClient.logout).toHaveBeenCalledTimes(2);
        expect(apiClient.refreshToken).toHaveBeenCalledTimes(1);
        expect(apiClient.logout).toHaveBeenNthCalledWith(2, { refreshToken: "renewed" });
        expect(UiUtils.showMessage).not.toHaveBeenCalled();
    });
});
