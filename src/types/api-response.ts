import type ApiClient from "../utils/api/api-client";
import type { ApiError } from "./api-error";
import type { RequestOptions, Response } from "./response";

/**
 * Base API response
 */
export type ApiResponse<T> = Response<T, ApiError>;

export type ApiRequestOptions = RequestOptions;

export type ExecuteApiRequest = <T>(
    request: (apiClient: ApiClient) => Promise<ApiResponse<T>>,
    options?: ApiRequestOptions
) => Promise<ApiResponse<T>>;
