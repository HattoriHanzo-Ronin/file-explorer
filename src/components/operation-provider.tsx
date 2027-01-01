import axios, { type AxiosInstance } from "axios";
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { DATABASE_KEYS } from "../constants/database";
import API_URL from "../constants/api";
import { STORAGE_ROOT_NAMES } from "../constants/storage-roots";
import { THUMBNAIL_CACHE } from "../constants/thumbnails";
import type { ApiRequestOptions, ApiResponse } from "../types/api-response";
import type { OperationContextType } from "../types/context";
import type { StorageRoot } from "../types/files";
import type { LocalRequestOptions, LocalResponse } from "../types/local-response";
import type { ListViewMode, MessageParams } from "../types/ui";
import type { SocketNotification } from "../types/socket-session";
import type ApiClient from "../utils/api/api-client";
import AxiosApiClient from "../utils/api/impl/axios-api-client";
import type AuthManager from "../utils/auth/auth-manager";
import TokenAuthManager from "../utils/auth/impl/token-auth-manager";
import NativeLocalFileOperation from "../utils/files/impl/native-local-file-operation";
import NativeRemoteFileOperation from "../utils/files/impl/native-remote-file-operation";
import LoadingManager from "../ui/loading-manager";
import LocalFileManager from "../utils/operations/local-file-manager";
import RemoteFileManager from "../utils/operations/remote-file-manager";
import KeychainStorage from "../utils/storage/impl/keychain-storage";
import NativeDatabase from "../utils/database/impl/native-database";
import DatabaseStorage from "../utils/storage/impl/database-storage";
import NativeThumbnailGenerator from "../utils/thumbnails/impl/native-thumbnail-generator";
import NativeSharing from "../utils/sharing/impl/native-sharing";
import UiUtils from "../utils/ui-utils";
import AppDialog from "./dialog";
import { useAppStateContext } from "./app-context-provider";

const OperationContext = createContext<OperationContextType>({} as OperationContextType);
const SOCKET_SESSION_REFRESH_INTERVAL = 600000;
const SOCKET_RETRY_LIMIT = 3;
const SOCKET_RETRY_INTERVAL = 1000;
const SOCKET_RECOVERY_INTERVAL = 15000;

function isListViewMode(value: unknown): value is ListViewMode {
    return value === "LIST" || value === "SMALL_ICONS" || value === "LARGE_ICONS";
}

export const useOperationContext = () => useContext(OperationContext);

export default function OperationProvider(props: PropsWithChildren) {
    const { children } = props;
    const {
        activeStorageRoot,
        externalRoots,
        isAuthenticated,
        localDirectory,
        modifyLocalFile,
        permission,
        setActiveStorageRoot,
        setExternalRoots,
        setFtpDirectory,
        setInternalRoot,
        setIsAuthenticated,
        setIsLoading,
        setLastLocalDir,
        setLastLocalRootId,
        setLocalDirectory,
        setModifyLocalFile,
        setModifyFtpFile,
        setPendingFtpDir,
        setUser,
        setViewMode,
        viewMode
    } = useAppStateContext();
    const [isInitialized, setIsInitialized] = useState<boolean>(false);
    const [isFtpSocketActive, setFtpSocketActive] = useState<boolean>(false);
    const [message, setMessage] = useState<MessageParams | null>(null);
    const viewModeRestored = useRef<boolean>(false);
    const [localFileOperation] = useState<NativeLocalFileOperation>(
        () => new NativeLocalFileOperation(STORAGE_ROOT_NAMES)
    );
    const [storage] = useState<KeychainStorage>(() => new KeychainStorage());
    const [database] = useState<NativeDatabase>(() => new NativeDatabase());
    const [preferenceStorage] = useState<DatabaseStorage>(() => new DatabaseStorage(database));
    const [thumbnailGenerator] = useState<NativeThumbnailGenerator>(
        () => new NativeThumbnailGenerator(THUMBNAIL_CACHE)
    );
    const [sharing] = useState<NativeSharing>(() => new NativeSharing());
    const [remoteFileOperation] = useState<NativeRemoteFileOperation>(() => new NativeRemoteFileOperation());
    const [localFileManager] = useState<LocalFileManager>(() => new LocalFileManager(localFileOperation, permission));
    const [remoteFileManager] = useState<RemoteFileManager>(
        () => new RemoteFileManager(remoteFileOperation, storage, permission, API_URL)
    );
    const [httpClient] = useState<AxiosInstance>(() => axios.create());
    const [apiClient] = useState<ApiClient>(() => {
        return new AxiosApiClient({ remoteFileManager, storage, apiUrl: API_URL, httpClient });
    });
    const [authManager] = useState<AuthManager>(() => {
        return new TokenAuthManager({ setIsAuthenticated, setUser, apiClient, storage });
    });
    const [loadingManager] = useState<LoadingManager>(() => new LoadingManager(setIsLoading));
    const addFtpChangeListener = useCallback(
        (listener: (notification: SocketNotification) => void): (() => void) => {
            return apiClient.addFtpChangeListener(listener);
        },
        [apiClient]
    );

    const executeApiRequest = useCallback(
        async function executeApi<T>(
            request: (apiClient: ApiClient) => Promise<ApiResponse<T>>,
            options: ApiRequestOptions = {}
        ): Promise<ApiResponse<T>> {
            const { isBackground = false, showError = !isBackground } = options;
            const executeRequest = () => request(apiClient);
            const runRequest = isBackground ? executeRequest : () => loadingManager.run(executeRequest);
            const revision = authManager.getRevision();
            let result = await runRequest();
            if (!result.success && result.error.code === "INVALID_TOKEN") {
                const restoreResult = await authManager.restoreSessionResult(revision);
                if (!restoreResult.success && restoreResult.error?.code === "NETWORK_ERROR") {
                    return { success: false, error: restoreResult.error };
                }

                if (restoreResult.success) {
                    result = await runRequest();
                }
            }

            if (!result.success && showError && result.error.message) {
                UiUtils.showMessage(result.error);
            }

            return result;
        },
        [apiClient, authManager, loadingManager]
    );

    const executeLocalRequest = useCallback(
        async function executeLocal<T>(
            request: (localFileManager: LocalFileManager) => Promise<LocalResponse<T>>,
            options: LocalRequestOptions = {}
        ): Promise<LocalResponse<T>> {
            const { isBackground = false, showError = !isBackground } = options;
            const executeRequest = async (): Promise<LocalResponse<T>> => {
                const result = await request(localFileManager);
                if (!result.success && showError && result.error.message) {
                    UiUtils.showMessage(result.error);
                }

                return result;
            };
            return isBackground ? executeRequest() : loadingManager.run(executeRequest);
        },
        [loadingManager, localFileManager]
    );

    const contextValues: OperationContextType = {
        addFtpChangeListener,
        authManager,
        executeApiRequest,
        executeLocalRequest,
        setFtpSocketActive,
        sharing,
        thumbnailGenerator
    };

    useEffect(() => {
        const removeListener = UiUtils.addMessageListener(setMessage);
        const subscription = AppState.addEventListener("change", (state) => {
            if (state !== "active") {
                setMessage(null);
            }
        });
        return () => {
            removeListener();
            subscription.remove();
        };
    }, []);

    useEffect(() => {
        const internalRoot = localFileOperation.getInternalRoot();
        setInternalRoot(internalRoot);
        setActiveStorageRoot(internalRoot);
        setLastLocalRootId(internalRoot.id);
        setLocalDirectory({ rootPath: internalRoot.path, dir: " ", content: [] });
        setIsInitialized(true);
    }, [localFileOperation, setActiveStorageRoot, setInternalRoot, setLastLocalRootId, setLocalDirectory]);

    useEffect(() => {
        let mounted = true;
        void preferenceStorage.get<ListViewMode>(DATABASE_KEYS.viewMode).then(
            (storedViewMode) => {
                if (mounted && isListViewMode(storedViewMode)) {
                    setViewMode(storedViewMode);
                }

                viewModeRestored.current = true;
            },
            () => {
                viewModeRestored.current = true;
            }
        );
        return () => {
            mounted = false;
        };
    }, [preferenceStorage, setViewMode]);

    useEffect(() => {
        if (viewModeRestored.current) {
            void preferenceStorage.set({ key: DATABASE_KEYS.viewMode, payload: viewMode });
        }
    }, [preferenceStorage, viewMode]);

    useEffect(() => {
        const updateExternalRoots = (roots: StorageRoot[]) => setExternalRoots(roots);
        void localFileOperation.getExternalRoots().then(updateExternalRoots, () => setExternalRoots([]));
        return localFileOperation.addStorageRootsChangeListener(updateExternalRoots);
    }, [localFileOperation, setExternalRoots]);

    useEffect(() => {
        const { id: activeRootId, type: activeRootType } = activeStorageRoot;
        if (activeRootType === "REMOVABLE" && !externalRoots.some(({ id }) => id === activeRootId)) {
            const internalRoot = localFileOperation.getInternalRoot();
            setActiveStorageRoot(internalRoot);
            setLocalDirectory({ rootPath: internalRoot.path, dir: " ", content: [] });
        }

        const rootPaths = [localFileOperation.getInternalRoot().path, ...externalRoots.map(({ path }) => path)];
        setModifyLocalFile((items) => {
            return items.filter(({ path: itemPath }) => rootPaths.some((path) => itemPath.startsWith(`${path}/`)));
        });
    }, [
        activeStorageRoot,
        externalRoots,
        localFileOperation,
        setActiveStorageRoot,
        setLocalDirectory,
        setModifyLocalFile
    ]);

    useEffect(() => {
        if (modifyLocalFile.length === 0) {
            setLastLocalRootId(activeStorageRoot.id);
            setLastLocalDir(localDirectory.dir);
        }
    }, [activeStorageRoot.id, localDirectory.dir, modifyLocalFile.length, setLastLocalDir, setLastLocalRootId]);

    useEffect(
        () => localFileOperation.addChangeListener(UiUtils.createFileOperationMessageListener()),
        [localFileOperation]
    );

    useEffect(() => {
        void (async () => {
            await apiClient.restoreOperations();
            await localFileManager.restore();
            apiClient.clearSettledOperations();
        })();
    }, [apiClient, localFileManager]);

    useEffect(() => {
        if (!isAuthenticated) {
            setFtpDirectory({ dir: " ", content: [], version: "" });
            setModifyFtpFile([]);
            setPendingFtpDir(null);
        }
    }, [isAuthenticated, setFtpDirectory, setModifyFtpFile, setPendingFtpDir]);

    useEffect(() => {
        let refreshTimer: ReturnType<typeof setTimeout> | null = null;
        let isActive = false;
        let generation = 0;
        let retries = 0;
        const clearRefreshTimer = (): void => {
            if (refreshTimer !== null) {
                clearTimeout(refreshTimer);
                refreshTimer = null;
            }
        };
        const refreshSocketSession = async (): Promise<void> => {
            clearRefreshTimer();
            const requestGeneration = generation;
            const result = await executeApiRequest((client) => client.refreshSocketSession(), { isBackground: true });
            if (!isActive || requestGeneration !== generation || refreshTimer !== null) {
                return;
            }

            let delay = SOCKET_SESSION_REFRESH_INTERVAL;
            if (result.success) {
                retries = 0;
            } else {
                delay = SOCKET_RECOVERY_INTERVAL;
                if (retries < SOCKET_RETRY_LIMIT) {
                    retries++;
                    delay = retries * SOCKET_RETRY_INTERVAL;
                }
            }

            refreshTimer = setTimeout(() => void refreshSocketSession(), delay);
        };
        const stopSocketSession = (): void => {
            isActive = false;
            generation++;
            clearRefreshTimer();
            apiClient.suspendSocketSession();
        };
        const startSocketSession = (): void => {
            if (!isAuthenticated || !isFtpSocketActive || isActive) {
                return;
            }

            isActive = true;
            retries = 0;
            void refreshSocketSession();
        };
        const removeReconnectListener = apiClient.addSocketReconnectListener(() => {
            if (!isActive) {
                return;
            }

            clearRefreshTimer();
            refreshTimer = setTimeout(() => void refreshSocketSession(), SOCKET_RETRY_INTERVAL);
        });
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") {
                startSocketSession();
                return;
            }

            stopSocketSession();
        });
        if (AppState.currentState === "active") {
            startSocketSession();
        }

        return () => {
            subscription.remove();
            removeReconnectListener();
            stopSocketSession();
        };
    }, [apiClient, executeApiRequest, isAuthenticated, isFtpSocketActive]);

    if (!isInitialized) {
        return null;
    }

    return (
        <OperationContext.Provider value={contextValues}>
            {children}
            <AppDialog
                visible={message !== null}
                title={message ? UiUtils.formatMessage(message) : undefined}
                onAccept={() => {
                    setMessage(null);
                }}
            />
        </OperationContext.Provider>
    );
}
