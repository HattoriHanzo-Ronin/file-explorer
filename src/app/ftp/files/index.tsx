import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { AppState, View } from "react-native";
import { useAppContext } from "../../../components/app-context-provider";
import { useOperationContext } from "../../../components/operation-provider";
import type { FtpEntry } from "../../../types/ftp";
import type { FtpStackParamList } from "../../../types/navigation";
import type { SocketNotification } from "../../../types/socket-session";
import List from "../../../components/list";
import LoadingWindow from "../../../components/loading-window";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import React from "react";
import useBackButtonEvent from "../../../hooks/use-back-button-event";
import { COMMON_STYLES } from "../../../styles/style";
import { useTheme } from "../../../components/theme-provider";

export default function Files() {
    const {
        ftpDirectory,
        isAuthenticated,
        pendingFtpDir,
        pendingStorageLoad,
        setFtpDirectory,
        setModifyFtpFile,
        setFtpSelectionDir,
        setPendingFtpDir,
        modifyFtpFile
    } = useAppContext();
    const { addFtpChangeListener, executeApiRequest, setFtpSocketActive } = useOperationContext();
    const { mode } = useTheme();
    const common = COMMON_STYLES[mode];
    const { content: ftpDirContent, dir: lastFtpDir, version: ftpVersion } = ftpDirectory;
    const navigation = useNavigation<NativeStackNavigationProp<FtpStackParamList>>();
    const isFocused = useIsFocused();
    const safeBottom = useSafeAreaInsets().bottom;
    const contentStyle = [common.explorerContent, { paddingBottom: safeBottom }];
    const directoryRequest = useRef<number>(0);
    const deferredChange = useRef<SocketNotification | null>(null);

    const loadDirectory = useCallback(
        async ({
            dir,
            isBackground,
            isNavigation = false
        }: {
            dir: string;
            isBackground: boolean;
            isNavigation?: boolean;
        }) => {
            const request = directoryRequest.current + 1;
            directoryRequest.current = request;
            try {
                const result = await executeApiRequest((apiClient) => apiClient.getDirectory(dir), {
                    isBackground,
                    showError: true
                });
                if (request !== directoryRequest.current) {
                    return;
                }

                if (result.success) {
                    const { entries: content, version } = result.data;
                    setFtpDirectory((current) => {
                        return isNavigation || current.dir === dir ? { dir, content, version } : current;
                    });
                    if (isNavigation) {
                        setModifyFtpFile([]);
                    }

                    return;
                }

                if (result.error.code === "NETWORK_ERROR") {
                    deferredChange.current = null;
                    setFtpDirectory((current) => ({ ...current, content: [], version: "" }));
                    setModifyFtpFile([]);
                }
            } finally {
                if (isNavigation && request === directoryRequest.current) {
                    setPendingFtpDir((current) => (current === dir ? null : current));
                }
            }
        },
        [executeApiRequest, setFtpDirectory, setModifyFtpFile, setPendingFtpDir]
    );
    const loadFocusedDirectory = useEffectEvent(() => {
        const selectedStorage = pendingStorageLoad.current === "ftp";
        if (selectedStorage) {
            pendingStorageLoad.current = null;
        }

        if (pendingFtpDir === null) {
            void loadDirectory({ dir: lastFtpDir, isBackground: !selectedStorage });
        }
    });
    const refreshDeferredDirectory = useEffectEvent(() => {
        const change = deferredChange.current;
        deferredChange.current = null;
        if (change?.dir === lastFtpDir && change.version !== ftpVersion) {
            void loadDirectory({ dir: lastFtpDir, isBackground: true });
        }
    });

    useBackButtonEvent("ftp");

    useEffect(() => {
        if (!isAuthenticated) {
            navigation.replace("login");
        }
    }, [isAuthenticated, navigation]);

    useEffect(() => {
        setFtpSocketActive(isAuthenticated && isFocused);
        return () => setFtpSocketActive(false);
    }, [isAuthenticated, isFocused, setFtpSocketActive]);

    useEffect(() => {
        if (isFocused && isAuthenticated) {
            loadFocusedDirectory();
        }

        return () => {
            directoryRequest.current++;
            deferredChange.current = null;
        };
    }, [isAuthenticated, isFocused]);

    useEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active" && isFocused && isAuthenticated) {
                loadFocusedDirectory();
            }
        });
        return () => subscription.remove();
    }, [isAuthenticated, isFocused]);

    useEffect(() => {
        if (!isFocused || !isAuthenticated) {
            return;
        }

        if (pendingFtpDir !== null) {
            void loadDirectory({ dir: pendingFtpDir, isBackground: true, isNavigation: true });
        } else {
            refreshDeferredDirectory();
        }
    }, [isAuthenticated, isFocused, loadDirectory, pendingFtpDir]);

    useEffect(() => {
        return addFtpChangeListener((change) => {
            const { dir, version } = change;
            if (!isFocused || !isAuthenticated || dir !== lastFtpDir || version === ftpVersion) {
                return;
            }

            if (pendingFtpDir !== null) {
                deferredChange.current = change;
                return;
            }

            void loadDirectory({ dir, isBackground: true });
        });
    }, [addFtpChangeListener, ftpVersion, isAuthenticated, isFocused, lastFtpDir, loadDirectory, pendingFtpDir]);

    return (
        <View style={common.root}>
            {isFocused && <LoadingWindow />}
            <View style={contentStyle}>
                <List
                    storage="ftp"
                    dirContent={ftpDirContent}
                    doubleTapAction={(name: string, type: FtpEntry["type"]) => {
                        if (type === "DIR") {
                            setPendingFtpDir(lastFtpDir === " " ? name : `${lastFtpDir}/${name}`);
                            return;
                        }

                        if (modifyFtpFile.length > 0) {
                            setModifyFtpFile([]);
                        }
                    }}
                    longPressAction={(name: string, type: FtpEntry["type"]) => {
                        if (!modifyFtpFile.some(({ path }) => path === name)) {
                            if (modifyFtpFile.length === 0) {
                                setFtpSelectionDir(lastFtpDir);
                            }

                            setModifyFtpFile([...modifyFtpFile, { path: name, type }]);
                        } else {
                            setModifyFtpFile(modifyFtpFile.filter(({ path }) => path !== name));
                        }
                    }}
                    oneTapAction={(name: string, type: FtpEntry["type"]) => {
                        if (modifyFtpFile.length > 0) {
                            setModifyFtpFile((current) => {
                                const hasName = current.find(({ path }) => path === name);
                                return hasName
                                    ? current.filter(({ path }) => path !== name)
                                    : [...current, { path: name, type }];
                            });
                        }
                    }}
                    selectAll={(selectAll, entries) => {
                        if (!selectAll) {
                            setModifyFtpFile([]);
                            return;
                        }

                        setFtpSelectionDir(lastFtpDir);
                        setModifyFtpFile(entries.map(({ name, type }) => ({ path: name, type })));
                    }}
                />
            </View>
        </View>
    );
}
