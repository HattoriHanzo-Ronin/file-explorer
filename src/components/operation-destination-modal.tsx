import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useAppContext } from "./app-context-provider";
import { useOperationContext } from "./operation-provider";
import { useTheme } from "./theme-provider";
import type {
    DestinationDirectoryListProps,
    DestinationOperationModalProps,
    DestinationStoragePickerProps
} from "../types/components";
import type { FileSystemEntry, LocalDirectoryUpdate, StorageRoot } from "../types/files";
import type { CreateDirectoryResponse, FtpEntry } from "../types/ftp";
import type { RemoteDirectoryOperationResult, RemoteMoveOperationResult } from "../types/file-operations";
import { OPERATION_DESTINATION } from "../styles/components/style";
import UiUtils from "../utils/ui-utils";
import Breadcrumb from "./breadcrumb";
import CreateDirectoryDialog from "./create-directory-dialog";

const ACTION_LABELS: Record<DestinationOperationModalProps["action"], string> = {
    copy: "Copiar",
    download: "Descargar",
    move: "Mover",
    upload: "Subir"
};

function isRemoteDestination(action: DestinationOperationModalProps["action"], ftpEntryCount: number): boolean {
    if (action === "upload") {
        return true;
    }

    return (action === "move" || action === "copy") && ftpEntryCount > 0;
}

function getDirectories(entries: FtpEntry[] | FileSystemEntry[], remote: boolean): string[] {
    return entries
        .filter((entry) => {
            if (remote) {
                return "type" in entry && entry.type === "DIR";
            }

            return "isDirectory" in entry && entry.isDirectory();
        })
        .map(({ name }) => name);
}

function DestinationStoragePicker(props: DestinationStoragePickerProps) {
    const {
        label,
        storage,
        storageText,
        roots: operationDestinationRoots,
        root: operationDestinationRoot,
        rootText
    } = OPERATION_DESTINATION;
    const { onSelectRoot, onToggleRoots, remoteDestination, root, roots, showRoots } = props;
    const { theme } = useTheme();

    return (
        <>
            <Text style={[label, { color: theme.textMuted }]}>Almacenamiento</Text>
            <Pressable
                disabled={remoteDestination}
                style={[storage, { backgroundColor: theme.surfaceMuted }]}
                onPress={onToggleRoots}
            >
                <Ionicons
                    name={remoteDestination ? "cloud-outline" : "phone-portrait-outline"}
                    color={theme.text}
                    size={18}
                />
                <Text style={[storageText, { color: theme.text }]}>{remoteDestination ? "Red" : root.name}</Text>
                {!remoteDestination && <Ionicons name="chevron-down" color={theme.text} size={18} />}
            </Pressable>
            {showRoots && (
                <View
                    style={[operationDestinationRoots, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                    {roots.map((item) => {
                        return (
                            <Pressable
                                key={item.id}
                                style={operationDestinationRoot}
                                onPress={() => onSelectRoot(item)}
                            >
                                <Text style={[rootText, { color: theme.text }]}>{item.name}</Text>
                            </Pressable>
                        );
                    })}
                </View>
            )}
        </>
    );
}

function DestinationDirectoryList(props: DestinationDirectoryListProps) {
    const { directoryList, loading, directory, directoryText, parentDirectoryText } = OPERATION_DESTINATION;
    const { directories, isLoading, onNavigateToParent, onOpenDirectory } = props;
    const { theme } = useTheme();

    return (
        <View style={[directoryList, { borderColor: theme.border }]}>
            {isLoading ? (
                <ActivityIndicator color={theme.accent} size="large" style={loading} />
            ) : (
                <ScrollView>
                    <Pressable style={directory} onPress={onNavigateToParent}>
                        <Ionicons name="arrow-up-outline" color={theme.textMuted} size={18} />
                        <Text style={[directoryText, { color: theme.text }]}>
                            .. <Text style={[parentDirectoryText, { color: theme.textMuted }]}>(Carpeta anterior)</Text>
                        </Text>
                    </Pressable>
                    {directories.map((name) => {
                        return (
                            <Pressable key={name} style={directory} onPress={() => onOpenDirectory(name)}>
                                <Ionicons name="folder-outline" color={theme.textMuted} size={18} />
                                <Text style={[directoryText, { color: theme.text }]}>{name}</Text>
                                <Ionicons name="chevron-forward" color={theme.textMuted} size={18} />
                            </Pressable>
                        );
                    })}
                </ScrollView>
            )}
        </View>
    );
}

export default function OperationDestinationModal(props: DestinationOperationModalProps) {
    const {
        backdrop,
        container,
        titleRow,
        title,
        pathRow,
        footer,
        create,
        createText,
        actions,
        cancel: operationDestinationCancel,
        cancelText,
        accept,
        acceptText: operationDestinationAcceptText
    } = OPERATION_DESTINATION;
    const { acceptDisabled = false, acceptText, action, onCancel, onClose, selectedCount, visible } = props;
    const {
        externalRoots,
        ftpSelectionDir,
        internalRoot,
        modifyFtpFile,
        modifyLocalFile,
        setFtpDirectory,
        setLocalDirectory,
        setModifyFtpFile,
        setModifyLocalFile
    } = useAppContext();
    const { executeApiRequest, executeLocalRequest } = useOperationContext();
    const { theme } = useTheme();
    const remoteDestination = isRemoteDestination(action, modifyFtpFile.length);
    const [root, setRoot] = useState<StorageRoot>(() => internalRoot);
    const [dir, setDir] = useState<string>(" ");
    const [entries, setEntries] = useState<FtpEntry[] | FileSystemEntry[] | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [showRoots, setShowRoots] = useState<boolean>(false);
    const [showCreateDirectory, setShowCreateDirectory] = useState<boolean>(false);
    const activeDirectoryRequest = useRef<symbol | null>(null);

    const loadDirectory = useCallback(
        async (targetDir: string, rootPath: string) => {
            const request = Symbol();
            activeDirectoryRequest.current = request;
            setIsLoading(true);
            try {
                if (remoteDestination) {
                    const result = await executeApiRequest((apiClient) => apiClient.getDirectory(targetDir), {
                        isBackground: true,
                        showError: true
                    });
                    if (activeDirectoryRequest.current !== request) {
                        return;
                    }

                    if (result.success) {
                        setDir(targetDir);
                        setEntries(result.data.entries);
                    } else if (result.error.code === "NETWORK_ERROR") {
                        setEntries(null);
                    }

                    return;
                }

                const result = await executeLocalRequest(
                    (localFileManager) => localFileManager.dir({ rootPath, path: targetDir }),
                    { isBackground: true }
                );
                if (activeDirectoryRequest.current === request && result.success) {
                    setEntries(result.data.entries);
                }
            } finally {
                if (activeDirectoryRequest.current === request) {
                    activeDirectoryRequest.current = null;
                    setIsLoading(false);
                }
            }
        },
        [executeApiRequest, executeLocalRequest, remoteDestination]
    );
    const loadCurrentDirectory = useEffectEvent(() => {
        void loadDirectory(dir, root.path);
    });

    useEffect(() => {
        if (visible) {
            loadCurrentDirectory();
        }

        return () => {
            activeDirectoryRequest.current = null;
        };
    }, [remoteDestination, visible]);

    function selectRoot(nextRoot: StorageRoot) {
        if (activeDirectoryRequest.current !== null) {
            return;
        }

        setRoot(nextRoot);
        setEntries(null);
        setDir(" ");
        setShowRoots(false);
        void loadDirectory(" ", nextRoot.path);
    }

    function navigateTo(nextDir: string) {
        if (activeDirectoryRequest.current !== null || nextDir === dir) {
            return;
        }

        if (!remoteDestination) {
            setEntries(null);
            setDir(nextDir);
        }

        void loadDirectory(nextDir, root.path);
    }

    function openDirectory(name: string) {
        navigateTo(dir === " " ? name : `${dir}/${name}`);
    }

    function navigateToParent() {
        const paths = dir.split("/").slice(0, -1);
        navigateTo(paths.length > 0 ? paths.join("/") : " ");
    }

    async function upload() {
        const result = await executeApiRequest(
            (apiClient) => apiClient.upload({ items: [...modifyLocalFile], remoteDir: dir }),
            { isBackground: true, showError: true }
        );
        if (result.success) {
            const { entries: content, version } = result.data;
            setFtpDirectory((current) => (current.dir === dir ? { ...current, content, version } : current));
        }
    }

    async function download(destination: string) {
        const result = await executeApiRequest(
            (apiClient) => {
                return apiClient.download({
                    items: [...modifyFtpFile],
                    remoteDir: ftpSelectionDir,
                    localRoot: root.path,
                    localDir: dir
                });
            },
            { isBackground: true, showError: true }
        );
        if (result.success) {
            const updates = await executeLocalRequest((manager) => manager.getDirectoryUpdates([destination]), {
                isBackground: true
            });
            if (updates.success) {
                UiUtils.applyLocalDirectoryUpdates({ setLocalDirectory, updates: updates.data });
            }
        }
    }

    async function copyMoveRemote(move: boolean) {
        const selectedEntries = modifyFtpFile.map(({ path, type }) => ({ name: path, type }));
        const result = await executeApiRequest<RemoteDirectoryOperationResult | RemoteMoveOperationResult>(
            (apiClient) => {
                if (move) {
                    return apiClient.moveEntries({ dir: ftpSelectionDir, entries: selectedEntries, destination: dir });
                }

                return apiClient.copyEntries({ dir: ftpSelectionDir, entries: selectedEntries, destination: dir });
            },
            { isBackground: true, showError: true }
        );
        if (result.success) {
            setFtpDirectory((current) => {
                if ("origin" in result.data && current.dir === ftpSelectionDir) {
                    const { entries: updatedEntries, version } = result.data.origin;
                    return { ...current, content: updatedEntries, version };
                }

                if (current.dir === dir) {
                    const directory = "destination" in result.data ? result.data.destination : result.data;
                    const { entries: updatedEntries, version } = directory;
                    return { ...current, content: updatedEntries, version };
                }

                return current;
            });
        }
    }

    async function copyMoveLocal(destination: string, move: boolean) {
        const result = await executeLocalRequest(
            (manager) => {
                if (move) {
                    return manager.move({ items: modifyLocalFile, destination });
                }

                return manager.copy({ items: modifyLocalFile, destination });
            },
            { isBackground: true, showError: true }
        );
        if (result.success) {
            UiUtils.applyLocalDirectoryUpdates({ setLocalDirectory, updates: result.data });
        }
    }

    async function executeOperation() {
        const destination = dir === " " ? root.path : `${root.path}/${dir}`;
        switch (action) {
            case "upload":
                await upload();
                break;
            case "download":
                await download(destination);
                break;
            case "copy":
                if (modifyFtpFile.length > 0) {
                    await copyMoveRemote(false);
                } else {
                    await copyMoveLocal(destination, false);
                }

                break;
            case "move":
                if (modifyFtpFile.length > 0) {
                    await copyMoveRemote(true);
                } else {
                    await copyMoveLocal(destination, true);
                }

                break;
        }

        setModifyFtpFile((current) => (current === modifyFtpFile ? [] : current));
        setModifyLocalFile((current) => (current === modifyLocalFile ? [] : current));
    }

    async function confirm() {
        onClose();
        await executeOperation();
    }

    function cancel() {
        onClose();
        onCancel?.();
    }

    function updateCreatedDirectory(content: CreateDirectoryResponse | LocalDirectoryUpdate[]) {
        if (!Array.isArray(content)) {
            const { entries: createdEntries, version } = content;
            setEntries(createdEntries);
            setFtpDirectory((current) => {
                return current.dir === dir ? { ...current, content: createdEntries, version } : current;
            });
            return;
        }

        const path = dir === " " ? root.path : `${root.path}/${dir}`;
        const update = content.find(({ path: updatePath }) => updatePath === path);
        if (update) {
            setEntries(update.entries);
        }
    }

    const directories = getDirectories(entries ?? [], remoteDestination);
    const roots = [internalRoot, ...externalRoots];
    const operationSelectedCount = selectedCount ?? (modifyLocalFile.length || modifyFtpFile.length);
    const actionLabel = ACTION_LABELS[action];
    const remoteDestinationUnavailable = remoteDestination && (isLoading || entries === null);

    return (
        <Modal animationType="fade" transparent visible={visible} onRequestClose={cancel}>
            <View style={backdrop}>
                <View style={[container, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View style={titleRow}>
                        <Text style={[title, { color: theme.text }]}>
                            {actionLabel} {operationSelectedCount}{" "}
                            {operationSelectedCount === 1 ? "archivo" : "archivos"}
                        </Text>
                    </View>
                    <DestinationStoragePicker
                        remoteDestination={remoteDestination}
                        root={root}
                        roots={roots}
                        showRoots={showRoots}
                        onSelectRoot={selectRoot}
                        onToggleRoots={() => setShowRoots((current) => !current)}
                    />
                    <View style={pathRow}>
                        <Breadcrumb dir={dir} onNavigate={navigateTo} />
                    </View>
                    <DestinationDirectoryList
                        directories={directories}
                        isLoading={isLoading}
                        onNavigateToParent={navigateToParent}
                        onOpenDirectory={openDirectory}
                    />
                    <View style={footer}>
                        <Pressable
                            disabled={remoteDestinationUnavailable}
                            style={create}
                            onPress={() => setShowCreateDirectory(true)}
                        >
                            <Ionicons name="folder-open-outline" color={theme.text} size={18} />
                            <Text style={[createText, { color: theme.text }]}>Nueva carpeta</Text>
                        </Pressable>
                        <View style={actions}>
                            <Pressable style={operationDestinationCancel} onPress={cancel}>
                                <Text style={[cancelText, { color: theme.danger }]}>Cancelar</Text>
                            </Pressable>
                            <Pressable
                                disabled={acceptDisabled || remoteDestinationUnavailable}
                                style={[accept, { backgroundColor: theme.accent }]}
                                onPress={() => void confirm()}
                            >
                                <Text style={operationDestinationAcceptText}>
                                    {acceptText ?? `${actionLabel} aquí`}
                                </Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </View>
            <CreateDirectoryDialog
                visible={showCreateDirectory}
                storage={remoteDestination ? "ftp" : "local"}
                rootPath={root.path}
                dir={dir}
                onClose={() => setShowCreateDirectory(false)}
                onCreated={updateCreatedDirectory}
            />
        </Modal>
    );
}
