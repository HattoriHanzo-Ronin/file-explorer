import type { LoginRequest, LoginResult, SessionRestoreResult } from "../../types/auth";

/** Token authentication and session lifecycle */
export default interface AuthManager {
    login(credentials: LoginRequest): Promise<LoginResult>;

    restoreSession(requestRevision?: number): Promise<boolean>;

    restoreSessionResult(requestRevision?: number): Promise<SessionRestoreResult>;

    logout(): Promise<void>;

    getRevision(): number;
}
