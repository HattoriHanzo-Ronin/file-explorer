import type AuthManager from "../auth-manager";
import type AuthManagerDependencies from "../../../types/auth/auth-manager";
import type { ApiResponse } from "../../../types/api-response";
import type {
    LoginRequest,
    LoginResponse,
    RefreshTokenRequest,
    LoginResult,
    SessionRestoreResult
} from "../../../types/auth";
import { STORAGE_KEYS } from "../../../constants/storage";
import UiUtils from "../../ui-utils";

/**
 * Authentication manager
 *
 * @author HattoriHanzo-Ronin
 */
export default class TokenAuthManager implements AuthManager {
    private static SESSION_GENERATION = 0;
    private readonly dependencies: AuthManagerDependencies;
    private restoreSessionRequest: Promise<SessionRestoreResult> | null = null;
    private sessionRevision = 0;
    private sessionActive = false;
    private tokenUpdates: Promise<void> = Promise.resolve();

    constructor(dependencies: AuthManagerDependencies) {
        this.dependencies = dependencies;
    }

    /**
     * Authenticates a user with credentials
     *
     * @param credentials Login credentials
     * @returns Login outcome and any field validation errors
     */
    async login(credentials: LoginRequest) {
        if (this.restoreSessionRequest) {
            await this.restoreSessionRequest;
        }

        const result = await this.authenticate(() => this.dependencies.apiClient.login(credentials));
        if (!result.success) {
            const { code, details } = result.error;
            const outcome: LoginResult = {
                success: false,
                details: code === "VALIDATION_FAILED" ? details : undefined
            };
            return outcome;
        }

        const outcome: LoginResult = { success: true };
        return outcome;
    }

    /**
     * Restores the current authentication session
     *
     * @param requestRevision Revision used by the failed request
     * @returns Whether the session was restored
     */
    async restoreSession(requestRevision?: number) {
        const { success } = await this.restoreSessionResult(requestRevision);
        return success;
    }

    /**
     * Restores the session and preserves any refresh error
     *
     * @param requestRevision Revision used by the failed request
     * @returns Session restoration result
     */
    async restoreSessionResult(requestRevision?: number) {
        if (requestRevision !== undefined && requestRevision !== this.sessionRevision) {
            const result: SessionRestoreResult = { success: this.sessionActive };
            return result;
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
    async logout() {
        await this.logoutSession(true);
    }

    /** Returns the current authentication revision */
    getRevision() {
        return this.sessionRevision;
    }

    /**
     * Retries logout once after renewing an expired access token
     *
     * @param canRetry Whether token renewal and another logout attempt are allowed
     */
    private async logoutSession(canRetry: boolean): Promise<void> {
        const { storage, apiClient } = this.dependencies;
        const refreshToken = await storage.get<RefreshTokenRequest>(STORAGE_KEYS.refreshToken);
        if (!refreshToken) {
            this.clearSession();
            await this.clearStoredTokens();
            return;
        }

        await apiClient.closeSocketSession();
        const result = await apiClient.logout(refreshToken);
        if (result.success) {
            this.clearSession();
            await this.clearStoredTokens();
            return;
        }

        if (result.error.code === "INVALID_TOKEN") {
            if (canRetry && (await this.restoreSession())) {
                await this.logoutSession(false);
            }

            return;
        }

        UiUtils.showMessage(result.error);
    }

    private async restoreCurrentSession(requestRevision = this.sessionRevision): Promise<SessionRestoreResult> {
        const { storage, apiClient } = this.dependencies;
        const refreshToken = await storage.get<RefreshTokenRequest>(STORAGE_KEYS.refreshToken);
        if (requestRevision !== this.sessionRevision) {
            return { success: this.sessionActive };
        }

        if (!refreshToken) {
            this.clearSession();
            return { success: false };
        }

        const result = await this.authenticate(() => apiClient.refreshToken(refreshToken));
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
        const { storage, apiClient, setUser, setIsAuthenticated } = this.dependencies;
        const { accessToken: storageKeysAccessToken, refreshToken: storageKeysRefreshToken } = STORAGE_KEYS;
        const generation = TokenAuthManager.SESSION_GENERATION;
        const result = await request();
        if (generation !== TokenAuthManager.SESSION_GENERATION) {
            return { success: false, error: { code: "SESSION_INVALIDATED", message: "" } };
        }

        const { success } = result;
        if (success) {
            const { user, refreshToken, accessToken } = result.data;
            await this.updateStoredTokens(() => {
                if (generation !== TokenAuthManager.SESSION_GENERATION) {
                    return [];
                }

                return [
                    storage.set<string>({ key: storageKeysAccessToken, payload: accessToken }),
                    storage.set<RefreshTokenRequest>({ key: storageKeysRefreshToken, payload: { refreshToken } })
                ];
            });
            if (generation !== TokenAuthManager.SESSION_GENERATION) {
                return { success: false, error: { code: "SESSION_INVALIDATED", message: "" } };
            }

            apiClient.setAccessToken(accessToken);
            setUser(user);
            this.sessionRevision++;
            this.sessionActive = true;
            setIsAuthenticated(true);
        }

        if (!success) {
            const { error } = result;
            const { code } = error;
            if (code === "INVALID_TOKEN") {
                this.clearSession();
                await this.clearStoredTokens();
                return result;
            }

            if (code !== "VALIDATION_FAILED") {
                UiUtils.showMessage(error);
            }
        }

        return result;
    }

    private async clearStoredTokens(): Promise<void> {
        const { storage } = this.dependencies;
        const { accessToken, refreshToken } = STORAGE_KEYS;
        await this.updateStoredTokens(() => [storage.delete(accessToken), storage.delete(refreshToken)]);
    }

    private updateStoredTokens(update: () => Promise<void>[]): Promise<void> {
        const pending = this.tokenUpdates.then(async () => {
            const results = await Promise.allSettled(update());
            for (const result of results) {
                if (result.status === "rejected") {
                    throw result.reason;
                }
            }
        });
        this.tokenUpdates = pending.catch(() => undefined);
        return pending;
    }

    private clearSession(): void {
        const { apiClient, setUser, setIsAuthenticated } = this.dependencies;
        TokenAuthManager.SESSION_GENERATION++;
        this.sessionRevision++;
        this.sessionActive = false;
        apiClient.clearSocketSession();
        apiClient.setAccessToken(null);

        setUser(null);
        setIsAuthenticated(false);
    }
}
