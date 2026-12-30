import axios, { AxiosError, type AxiosAdapter, type AxiosInstance } from "axios";
import AxiosApiClient from "../../../../src/utils/api/impl/axios-api-client";
import { FILE_OPERATION_NOTIFICATION_TEXTS } from "../../../../src/constants/file-operations";

const API_URL = "https://api.example.test";

function createApiClient(httpClient: AxiosInstance) {
    return new AxiosApiClient({
        apiUrl: API_URL,
        httpClient,
        remoteFileManager: {} as never,
        storage: {} as never
    });
}

test("updates authorization only on its injected HTTP client and removes it on logout", async () => {
    const received: unknown[] = [];
    const adapter: AxiosAdapter = async (config) => {
        received.push(config.headers.get("Authorization"));
        expect(config.url).toBe(`${API_URL}/ftp`);
        return { config, status: 200, statusText: "OK", headers: { "data-version": "1" }, data: [] };
    };
    const first = createApiClient(axios.create({ adapter }));
    const second = createApiClient(axios.create({ adapter }));
    const globalAuthorization = axios.defaults.headers.common.Authorization;
    first.setAccessToken("access");
    await first.getDirectory();
    await second.getDirectory();
    first.setAccessToken("renewed");
    await first.getDirectory();
    first.setAccessToken(null);
    await first.getDirectory();
    expect(received).toEqual(["Bearer access", undefined, "Bearer renewed", undefined]);
    expect(axios.defaults.headers.common.Authorization).toBe(globalAuthorization);
});

test.each([
    { status: 500, code: "FTP_POOL_RESTORE_FAILED", message: "Servidor desconectado" },
    { status: 507, code: "FTP_QUOTA_EXCEEDED", message: "Se ha superado la cuota de almacenamiento" }
])("preserves structured HTTP $status errors from the injected transport", async ({ status, code, message }) => {
    const error = { code, message, details: [{ message: "Detalle del servidor" }] };
    const apiClient = createApiClient(
        axios.create({
            adapter: async (config) => {
                throw new AxiosError("Request failed", "ERR_BAD_RESPONSE", config, undefined, {
                    config,
                    status,
                    statusText: "Server Error",
                    headers: { "content-type": "application/json" },
                    data: JSON.stringify(error)
                });
            }
        })
    );
    await expect(apiClient.getDirectory()).resolves.toEqual({ success: false, error });
});

test("preserves the connection error from the injected transport", async () => {
    const apiClient = createApiClient(
        axios.create({
            adapter: async () => {
                throw new AxiosError("Network Error", "ERR_NETWORK");
            }
        })
    );
    await expect(apiClient.getDirectory()).resolves.toEqual({
        success: false,
        error: { code: "NETWORK_ERROR", message: FILE_OPERATION_NOTIFICATION_TEXTS.serverConnection }
    });
});
