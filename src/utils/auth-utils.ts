import type { ApiResponse } from "../types/api-response";
import type { AuthUser, LoginRequest, LoginResponse, RefreshTokenRequest } from "../types/auth";
import { STORAGE_KEYS } from "../constants/storage";
import axios from "axios";
import ApiUtils from "./api-utils";
import type { Storage } from "./storage/storage";
import UiUtils from "./ui-utils";
import type { ApiError, ApiValidationErrorDetail } from "../types/api-error";

type SessionRestoreResult = { success: true } | { success: false; error?: ApiError };
type LoginResult = { success: true } | { success: false; details?: ApiValidationErrorDetail[] };

/**
 * Authentication manager
 *
 * @author HattoriHanzo-Ronin
 */
export default class AuthUtils {
    private static AUTH_INTERCEPTOR_ID: number | null = null;
    private static SESSION_GENERATION = 0;
    private setIsAuthenticated: (isAuthenticated: boolean) => void;
    private setUser: (user: AuthUser | null) => void;
    private storage: Storage;
    private apiUtils: ApiUtils;
    private restoreSessionRequest: Promise<SessionRestoreResult> | null = null;
    private sessionRevision = 0;
    private sessionActive = false;

    constructor(
        setIsAuthenticated: (isAuthenticated: boolean) => void,
        setUser: (user: AuthUser | null) => void,
        apiUtils: ApiUtils,
        storage: Storage
    ) {
        this.setIsAuthenticated = setIsAuthenticated;
        this.setUser = setUser;
        this.apiUtils = apiUtils;
        this.storage = storage;
    }

    /**
     * Authenticates a user with credentials
     *
     * @param credentials Login credentials
     * @returns Login outcome and any field validation errors
     */
    async login(credentials: LoginRequest): Promise<LoginResult> {
        if (this.restoreSessionRequest) {
            await this.restoreSessionRequest;
        }

        const result = await this.authenticate(() => this.apiUtils.login(credentials));
        if (!result.success) {
            const { code, details } = result.error;
            return { success: false, details: code === "VALIDATION_FAILED" ? details : undefined };
        }

        return { success: true };
    }

    /**
     * Restores the current authentication session
     *
     * @param requestRevision Revision used by the failed request
     * @returns Whether the session was restored
     */
    async restoreSession(requestRevision?: number): Promise<boolean> {
        const { success } = await this.restoreSessionResult(requestRevision);
        return success;
    }

    /**
     * Restores the session and preserves any refresh error
     *
     * @param requestRevision Revision used by the failed request
     * @returns Session restoration result
     */
    async restoreSessionResult(requestRevision?: number): Promise<SessionRestoreResult> {
        if (requestRevision !== undefined && requestRevision !== this.sessionRevision) {
            return { success: this.sessionActive };
        }

        if (!this.restoreSessionRequest) {
            this.restoreSessionRequest = this.restoreCurrentSession(requestRevision).finally(() => {
                this.restoreSessionRequest = null;
            });
        }

        return this.restoreSessionRequest;
    }

    /**
     * Closes the current authentication session
     */
    async logout(): Promise<void> {
        const refreshToken = await this.storage.get<RefreshTokenRequest>(STORAGE_KEYS.refreshToken);
        if (!refreshToken) {
            this.clearSession();
            return;
        }

        await this.apiUtils.closeSocketSession();
        const result = await this.apiUtils.logout(refreshToken);
        if (result.success) {
            await this.clearStoredTokens();
            this.clearSession();
            return;
        }

        if (result.error.code === "INVALID_TOKEN") {
            if (await this.restoreSession()) {
                await this.logout();
            }

            return;
        }

        UiUtils.showMessage(result.error);
    }

    get revision(): number {
        return this.sessionRevision;
    }

    private async restoreCurrentSession(requestRevision?: number): Promise<SessionRestoreResult> {
        const refreshToken = await this.storage.get<RefreshTokenRequest>(STORAGE_KEYS.refreshToken);
        if (requestRevision !== undefined && requestRevision !== this.sessionRevision) {
            return { success: this.sessionActive };
        }

        if (!refreshToken) {
            this.clearSession();
            return { success: false };
        }

        const result = await this.authenticate(() => this.apiUtils.refreshToken(refreshToken));
        return result.success ? { success: true } : result;
    }

    /**
     * Authenticates using an API request
     *
     * @param request Authentication request
     * @returns Authentication response
     */
    private async authenticate(
        request: () => Promise<ApiResponse<LoginResponse>>
    ): Promise<ApiResponse<LoginResponse>> {
        const { accessToken: storageKeysAccessToken, refreshToken: storageKeysRefreshToken } = STORAGE_KEYS;
        const generation = AuthUtils.SESSION_GENERATION;
        const result = await request();
        if (generation !== AuthUtils.SESSION_GENERATION) {
            return { success: false, error: { code: "SESSION_INVALIDATED", message: "" } };
        }

        const { success } = result;
        if (success) {
            const { user, refreshToken, accessToken } = result.data;
            await Promise.all([
                this.storage.set<string>({ key: storageKeysAccessToken, payload: accessToken }),
                this.storage.set<RefreshTokenRequest>({ key: storageKeysRefreshToken, payload: { refreshToken } })
            ]);
            if (AuthUtils.AUTH_INTERCEPTOR_ID !== null) {
                axios.interceptors.request.eject(AuthUtils.AUTH_INTERCEPTOR_ID);
            }

            AuthUtils.AUTH_INTERCEPTOR_ID = axios.interceptors.request.use((config) => {
                config.headers.Authorization = `Bearer ${accessToken}`;
                return config;
            });
            this.setUser(user);
            this.sessionRevision++;
            this.sessionActive = true;
            this.setIsAuthenticated(true);
        }

        if (!success) {
            const { error } = result;
            const { code } = error;
            if (code === "INVALID_TOKEN") {
                await this.clearStoredTokens();
                this.clearSession();
                return result;
            }

            if (code !== "VALIDATION_FAILED") {
                UiUtils.showMessage(error);
            }
        }

        return result;
    }

    private async clearStoredTokens(): Promise<void> {
        const { accessToken, refreshToken } = STORAGE_KEYS;
        await Promise.all([this.storage.delete(accessToken), this.storage.delete(refreshToken)]);
    }

    private clearSession(): void {
        AuthUtils.SESSION_GENERATION++;
        this.sessionRevision++;
        this.sessionActive = false;
        this.apiUtils.clearSocketSession();
        if (AuthUtils.AUTH_INTERCEPTOR_ID !== null) {
            axios.interceptors.request.eject(AuthUtils.AUTH_INTERCEPTOR_ID);
            AuthUtils.AUTH_INTERCEPTOR_ID = null;
        }

        this.setUser(null);
        this.setIsAuthenticated(false);
    }
}
