import { useCallback, useEffect } from "react";
import { useIsFocused } from "@react-navigation/native";
import { Text, View } from "react-native";
import { useAppContext } from "../../components/app-context-provider";
import { useOperationContext } from "../../components/operation-provider";
import type { DirContent } from "../../types/files";
import type { LocalRequestOptions } from "../../types/local-response";
import List from "../../components/list";
import LoadingWindow from "../../components/loading-window";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import React from "react";
import UiUtils from "../../utils/ui-utils";
import useBackButtonEvent from "../../hooks/use-back-button-event";
import FileUtils from "../../utils/file-utils";
import LocalFileManager from "../../utils/operations/local-file-manager";
import { COMMON_STYLES } from "../../styles/style";
import { useTheme } from "../../components/theme-provider";
import AppDialog from "../../components/dialog";
import { APP_DIALOG } from "../../styles/components/style";

export default function Local() {
    const {
        activeStorageRoot,
        isLoading,
        localDirectory,
        modifyLocalFile,
        pendingStorageLoad,
        permission,
        setLocalDirectory,
        setModifyLocalFile
    } = useAppContext();
    const { executeLocalRequest } = useOperationContext();
    const { mode, theme } = useTheme();
    const common = COMMON_STYLES[mode];
    const { id: rootId, path: rootPath } = activeStorageRoot;
    const { content: dirContent, dir: lastLocalDir } = localDirectory;
    const [archiveName, setArchiveName] = React.useState<string | null>(null);
    const isFocused = useIsFocused();
    const safeBottom = useSafeAreaInsets().bottom;
    const contentStyle = [common.explorerContent, { paddingBottom: safeBottom }];
    const loadDirectory = useCallback(
        async (dir: string, options: LocalRequestOptions) => {
            const result = await executeLocalRequest(
                (localFileManager) => localFileManager.dir({ rootPath, path: dir }),
                options
            );
            if (result.success) {
                setLocalDirectory((current) => {
                    return current.rootPath === rootPath && current.dir === dir
                        ? { ...current, content: result.data.entries }
                        : current;
                });
            }
        },
        [executeLocalRequest, rootPath, setLocalDirectory]
    );

    async function extractArchive(name: string) {
        const result = await executeLocalRequest(
            (localFileManager) => localFileManager.extract({ rootPath, dir: lastLocalDir, name }),
            { isBackground: true, showError: true }
        );
        if (result.success) {
            UiUtils.applyLocalDirectoryUpdates({ setLocalDirectory, updates: result.data });
        }
    }

    async function openFile(name: string) {
        if (FileUtils.getTypeFile(name) === "compress") {
            setArchiveName(name);
            return;
        }

        await executeLocalRequest(
            (localFileManager) => localFileManager.openFile({ rootPath, dir: lastLocalDir, name }),
            { isBackground: true, showError: true }
        );
    }

    useBackButtonEvent("local");

    useEffect(() => {
        void permission.ensureStoragePermission();
    }, [permission]);

    useEffect(() => {
        if (isFocused) {
            const selectedStorage = pendingStorageLoad.current === "local";
            if (selectedStorage) {
                pendingStorageLoad.current = null;
            }

            void loadDirectory(lastLocalDir, { isBackground: !selectedStorage, showError: true });
        }
    }, [isFocused, lastLocalDir, loadDirectory, pendingStorageLoad, rootId]);

    useEffect(() => {
        const interval = setInterval(() => {
            void (async () => {
                if (!isLoading) {
                    const result = await executeLocalRequest(
                        (localFileManager) => localFileManager.getVersion({ rootPath, path: lastLocalDir }),
                        { isBackground: true }
                    );
                    if (result.success && result.data.version !== LocalFileManager.localVersion) {
                        void loadDirectory(lastLocalDir, { isBackground: true });
                    }
                }
            })();
        }, 2000);
        return () => clearInterval(interval);
    }, [executeLocalRequest, isLoading, lastLocalDir, loadDirectory, rootPath]);

    return (
        <View style={common.root}>
            {isFocused && <LoadingWindow />}
            <View style={contentStyle}>
                <List
                    storage="local"
                    dirContent={dirContent.map(({ isDirectory, name, path }) => {
                        return {
                            name,
                            type: isDirectory() ? "dir" : "file",
                            thumbnailPath: path
                        };
                    })}
                    doubleTapAction={(name: string, type: DirContent["type"]) => {
                        if (type === "dir") {
                            setLocalDirectory((current) => {
                                return {
                                    ...current,
                                    dir: current.dir === " " ? name : `${current.dir}/${name}`,
                                    content: []
                                };
                            });
                        }

                        if (type === "file" && modifyLocalFile.length === 0) {
                            void openFile(name);
                        }

                        if (modifyLocalFile.length > 0) {
                            setModifyLocalFile([]);
                        }
                    }}
                    longPressAction={(name: string, type: DirContent["type"]) => {
                        const relativePath = lastLocalDir === " " ? name : `${lastLocalDir}/${name}`;
                        const absolutePath = `${rootPath}/${relativePath}`;
                        if (!modifyLocalFile.some(({ path: entryPath }) => entryPath === absolutePath)) {
                            setModifyLocalFile([
                                ...modifyLocalFile,
                                {
                                    path: absolutePath,
                                    type
                                }
                            ]);
                        } else {
                            setModifyLocalFile(
                                modifyLocalFile.filter(({ path: entryPath }) => entryPath !== absolutePath)
                            );
                        }
                    }}
                    oneTapAction={(name: string, type: DirContent["type"]) => {
                        const size = modifyLocalFile.length;
                        const relativePath = lastLocalDir === " " ? name : `${lastLocalDir}/${name}`;
                        const absolutePath = `${rootPath}/${relativePath}`;
                        if (size > 0) {
                            setModifyLocalFile((current) => {
                                const hasName = current.some(({ path }) => path === absolutePath);
                                return hasName
                                    ? current.filter(({ path }) => path !== absolutePath)
                                    : [...current, { path: absolutePath, type }];
                            });
                        }
                    }}
                    selectAll={(selectAll) => {
                        if (!selectAll) {
                            setModifyLocalFile([]);
                            return;
                        }

                        setModifyLocalFile(
                            dirContent.map(({ path, isDirectory }) => {
                                return {
                                    path,
                                    type: isDirectory() ? "dir" : "file"
                                };
                            })
                        );
                    }}
                />
            </View>
            <AppDialog
                visible={archiveName !== null}
                onCancel={() => setArchiveName(null)}
                onAccept={() => {
                    if (archiveName) {
                        void extractArchive(archiveName);
                    }

                    setArchiveName(null);
                }}
            >
                <Text style={[APP_DIALOG.message, { color: theme.text }]}>Se va a descomprimir el archivo</Text>
            </AppDialog>
        </View>
    );
}
