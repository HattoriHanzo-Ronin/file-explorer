import type { LoginRequest, LoginResult, SessionRestoreResult } from "../../types/auth";

/**
 * Token authentication and session lifecycle
 *
 * @author HattoriHanzo-Ronin
 */
export default interface AuthManager {
    /**
     * Authenticates a user with credentials
     *
     * @param credentials.username Username
     * @param credentials.password Password
     * @returns Login outcome and any field validation errors
     */
    login(credentials: LoginRequest): Promise<LoginResult>;

    /**
     * Restores the current authentication session
     *
     * @param requestRevision Revision used by the failed request
     * @returns Whether the session was restored
     */
    restoreSession(requestRevision?: number): Promise<boolean>;

    /**
     * Restores the session and preserves any refresh error
     *
     * @param requestRevision Revision used by the failed request
     * @returns Session restoration result
     */
    restoreSessionResult(requestRevision?: number): Promise<SessionRestoreResult>;

    /**
     * Closes the current authentication session
     */
    logout(): Promise<void>;

    /**
     * Returns the current authentication revision
     *
     * @returns Authentication revision
     */
    getRevision(): number;
}
