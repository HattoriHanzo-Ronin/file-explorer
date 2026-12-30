import type { ApiError, ApiValidationErrorDetail } from "./api-error";

type UserRole = "ADMIN" | "FTP" | "NET";

export interface LoginRequest {
    username: string;
    password: string;
}

export interface RefreshTokenRequest {
    refreshToken: string;
}

/** Authenticated user and granted roles */
export interface AuthUser {
    id: string;
    username: string;
    roles: UserRole[];
    scope?: UserRole[];
}

interface AuthResponse extends RefreshTokenRequest {
    user: AuthUser;
    accessToken: string;
}

export type LogoutRequest = RefreshTokenRequest;
export type LoginResponse = AuthResponse;
export type RefreshTokenResponse = AuthResponse;

/** Session restoration outcome; a missing saved session has no error */
export type SessionRestoreResult = { success: true } | { success: false; error?: ApiError };

/** Login outcome with optional input validation details */
export type LoginResult = { success: true } | { success: false; details?: ApiValidationErrorDetail[] };
