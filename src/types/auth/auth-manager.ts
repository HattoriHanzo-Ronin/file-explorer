import type { AppStateContextType } from "../context";
import type ApiClient from "../../utils/api/api-client";
import type { Storage } from "../../utils/storage/storage";

/** Dependencies supplied to a token authentication manager */
export default interface AuthManagerDependencies {
    readonly apiClient: ApiClient;
    readonly storage: Storage;
    readonly setIsAuthenticated: AppStateContextType["setIsAuthenticated"];
    readonly setUser: AppStateContextType["setUser"];
}
