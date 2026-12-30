import type RemoteFileManager from "../../utils/operations/remote-file-manager";
import type { Storage } from "../../utils/storage/storage";

/** Dependencies supplied to an API client implementation */
export default interface ApiClientDependencies<HttpClient> {
    readonly httpClient: HttpClient;
    readonly remoteFileManager: RemoteFileManager;
    readonly storage: Storage;
    readonly apiUrl: string;
}
