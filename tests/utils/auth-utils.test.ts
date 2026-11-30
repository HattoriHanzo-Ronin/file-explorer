import axios from "axios";
import type { AuthUser, LoginResponse, RefreshTokenRequest } from "../../src/types/auth";
import AuthUtils from "../../src/utils/auth-utils";
import UiUtils from "../../src/utils/ui-utils";
import { STORAGE_KEYS } from "../../src/constants/storage";

const USER: AuthUser = { id: "user-1", username: "ronin", roles: ["FTP"] };
const RESPONSE: LoginResponse = { user: USER, accessToken: "access", refreshToken: "refresh" };

function createAuthUtils() {
    const setIsAuthenticated = jest.fn();
    const setUser = jest.fn();
    const apiUtils = {
        login: jest.fn(),
        refreshToken: jest.fn(),
        logout: jest.fn(),
        closeSocketSession: jest.fn(),
        clearSocketSession: jest.fn()
    };
    const storage = {
        get: jest.fn(),
        set: jest.fn().mockResolvedValue(undefined),
        delete: jest.fn().mockResolvedValue(undefined)
    };
    return {
        apiUtils,
        authUtils: new AuthUtils(setIsAuthenticated, setUser, apiUtils as never, storage),
        setIsAuthenticated,
        setUser,
        storage
    };
}

describe("AuthUtils", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(axios.interceptors.request, "use").mockReturnValue(1);
        jest.spyOn(axios.interceptors.request, "eject").mockImplementation();
        jest.spyOn(UiUtils, "showMessage").mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("persists tokens and authenticates after a successful login", async () => {
        const { apiUtils, authUtils, setIsAuthenticated, setUser, storage } = createAuthUtils();
        apiUtils.login.mockResolvedValue({ success: true, data: RESPONSE });
        await expect(authUtils.login({ username: "ronin", password: "secret" })).resolves.toEqual({ success: true });
        expect(storage.set).toHaveBeenCalledWith({ key: STORAGE_KEYS.accessToken, payload: "access" });
        expect(storage.set).toHaveBeenCalledWith({
            key: STORAGE_KEYS.refreshToken,
            payload: { refreshToken: "refresh" }
        });
        expect(setUser).toHaveBeenCalledWith(USER);
        expect(setIsAuthenticated).toHaveBeenCalledWith(true);
    });

    it("returns validation details without showing a message", async () => {
        const { apiUtils, authUtils } = createAuthUtils();
        const details = [{ field: "username", message: "Obligatorio" }];
        apiUtils.login.mockResolvedValue({
            success: false,
            error: { code: "VALIDATION_FAILED", message: "", details }
        });
        await expect(authUtils.login({ username: "ronin", password: "secret" })).resolves.toEqual({
            success: false,
            details
        });
        expect(UiUtils.showMessage).not.toHaveBeenCalled();
    });

    it("forwards credentials to the API", async () => {
        const { apiUtils, authUtils } = createAuthUtils();
        const credentials = { username: " ", password: "" };
        apiUtils.login.mockResolvedValue({
            success: false,
            error: { code: "VALIDATION_FAILED", message: "", details: [] }
        });
        await expect(authUtils.login(credentials)).resolves.toEqual({ success: false, details: [] });
        expect(apiUtils.login).toHaveBeenCalledWith(credentials);
    });

    it("clears a missing persisted session", async () => {
        const { apiUtils, authUtils, setIsAuthenticated, setUser, storage } = createAuthUtils();
        storage.get.mockResolvedValue(null);
        await expect(authUtils.restoreSession()).resolves.toBe(false);
        expect(apiUtils.refreshToken).not.toHaveBeenCalled();
        expect(storage.delete).not.toHaveBeenCalled();
        expect(setUser).toHaveBeenCalledWith(null);
        expect(setIsAuthenticated).toHaveBeenCalledWith(false);
    });

    it("restores a persisted refresh token", async () => {
        const { apiUtils, authUtils, storage } = createAuthUtils();
        const refreshToken: RefreshTokenRequest = { refreshToken: "stored" };
        storage.get.mockResolvedValue(refreshToken);
        apiUtils.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        await expect(authUtils.restoreSession()).resolves.toBe(true);
        expect(apiUtils.refreshToken).toHaveBeenCalledWith(refreshToken);
    });

    it("shares one refresh between concurrent session restorations", async () => {
        const { apiUtils, authUtils, storage } = createAuthUtils();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        let finishRefresh!: (result: { success: true; data: LoginResponse }) => void;
        apiUtils.refreshToken.mockReturnValue(
            new Promise((resolve) => {
                finishRefresh = resolve;
            })
        );
        const first = authUtils.restoreSession();
        const second = authUtils.restoreSession();
        await Promise.resolve();
        expect(apiUtils.refreshToken).toHaveBeenCalledTimes(1);
        finishRefresh({ success: true, data: RESPONSE });
        await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
        expect(storage.delete).not.toHaveBeenCalled();
    });

    it("does not refresh again for an error from before a successful refresh", async () => {
        const { apiUtils, authUtils, storage } = createAuthUtils();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiUtils.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        const revision = authUtils.revision;
        await expect(authUtils.restoreSession(revision)).resolves.toBe(true);
        await expect(authUtils.restoreSession(revision)).resolves.toBe(true);
        expect(apiUtils.refreshToken).toHaveBeenCalledTimes(1);
    });

    it("finishes an automatic refresh before submitting a manual login", async () => {
        const { apiUtils, authUtils, storage } = createAuthUtils();
        const credentials = { username: "ronin", password: "secret" };
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiUtils.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        apiUtils.login.mockResolvedValue({ success: true, data: { ...RESPONSE, accessToken: "manual" } });

        const refresh = authUtils.restoreSession();
        const login = authUtils.login(credentials);
        expect(apiUtils.login).not.toHaveBeenCalled();
        await Promise.all([refresh, login]);

        expect(apiUtils.login).toHaveBeenCalledWith(credentials);
        expect(storage.set.mock.calls.filter(([{ key }]) => key === STORAGE_KEYS.accessToken)).toEqual([
            [{ key: STORAGE_KEYS.accessToken, payload: "access" }],
            [{ key: STORAGE_KEYS.accessToken, payload: "manual" }]
        ]);
    });

    it("preserves a shared refresh connection error without clearing the session", async () => {
        const { apiUtils, authUtils, setIsAuthenticated, storage } = createAuthUtils();
        apiUtils.login.mockResolvedValue({ success: true, data: RESPONSE });
        await authUtils.login({ username: "ronin", password: "secret" });
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        const error = { code: "NETWORK_ERROR", message: "No se pudo conectar con el servidor" };
        apiUtils.refreshToken.mockResolvedValue({ success: false, error });

        const revision = authUtils.revision;
        const results = await Promise.all([
            authUtils.restoreSession(),
            authUtils.restoreSessionResult(revision),
            authUtils.restoreSessionResult(revision)
        ]);

        expect(results).toEqual([false, { success: false, error }, { success: false, error }]);
        expect(apiUtils.refreshToken).toHaveBeenCalledTimes(1);
        expect(UiUtils.showMessage).toHaveBeenCalledTimes(1);
        expect(UiUtils.showMessage).toHaveBeenCalledWith(error);
        expect(storage.delete).not.toHaveBeenCalled();
        expect(setIsAuthenticated).not.toHaveBeenCalledWith(false);
        expect(authUtils.revision).toBe(revision);
    });

    it("clears a rejected refresh token without showing an invalid token message", async () => {
        const { apiUtils, authUtils, setIsAuthenticated, storage } = createAuthUtils();
        const error = { code: "INVALID_TOKEN", message: "Token inválido" };
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiUtils.refreshToken.mockResolvedValue({ success: false, error });

        await expect(authUtils.restoreSessionResult()).resolves.toEqual({ success: false, error });
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
        expect(setIsAuthenticated).toHaveBeenCalledWith(false);
        expect(UiUtils.showMessage).not.toHaveBeenCalled();
    });

    it("removes both local tokens when logout overlaps a refresh already writing them", async () => {
        const { apiUtils, authUtils, setIsAuthenticated, storage } = createAuthUtils();
        storage.get.mockResolvedValue({ refreshToken: "stored" });
        apiUtils.refreshToken.mockResolvedValue({ success: true, data: RESPONSE });
        apiUtils.logout.mockResolvedValue({ success: true, data: undefined });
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
        const refresh = authUtils.restoreSession();
        await writeStarted;
        const logout = authUtils.logout();

        await expect(sessionCleared).resolves.toBe(false);
        expect(storage.delete).not.toHaveBeenCalled();
        finishWrite();

        await expect(refresh).resolves.toBe(false);
        await logout;
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
        expect(setIsAuthenticated).not.toHaveBeenCalledWith(true);
    });

    it("refreshes an expired access token before retrying logout", async () => {
        const { apiUtils, authUtils, storage } = createAuthUtils();
        const refreshToken = { refreshToken: "stored" };
        storage.get
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValueOnce(refreshToken)
            .mockResolvedValueOnce({ refreshToken: "renewed" });
        apiUtils.logout
            .mockResolvedValueOnce({ success: false, error: { code: "INVALID_TOKEN", message: "Caducado" } })
            .mockResolvedValueOnce({ success: true, data: undefined });
        apiUtils.refreshToken.mockResolvedValue({ success: true, data: { ...RESPONSE, refreshToken: "renewed" } });
        await authUtils.logout();
        expect(apiUtils.refreshToken).toHaveBeenCalledWith(refreshToken);
        expect(apiUtils.logout).toHaveBeenNthCalledWith(2, { refreshToken: "renewed" });
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.accessToken);
        expect(storage.delete).toHaveBeenCalledWith(STORAGE_KEYS.refreshToken);
    });
});
