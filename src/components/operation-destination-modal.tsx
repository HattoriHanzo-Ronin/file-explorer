import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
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
import type { RemoteCopyOperationResult, RemoteMoveOperationResult } from "../types/file-operations";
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

function DestinationStoragePicker(props: DestinationStoragePickerProps) {
    const { label, storage, storageText, roots: operationDestinationRoots, root: operationDestinationRoot, rootText } = OPERATION_DESTINATION;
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
                <Text style={[storageText, { color: theme.text }]}>
                    {remoteDestination ? "Red" : root.name}
                </Text>
                {!remoteDestination && <Ionicons name="chevron-down" color={theme.text} size={18} />}
            </Pressable>
            {showRoots && (
                <View
                    style={[operationDestinationRoots, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                    {roots.map((item) => (
                        <Pressable key={item.id} style={operationDestinationRoot} onPress={() => onSelectRoot(item)}>
                            <Text style={[rootText, { color: theme.text }]}>{item.name}</Text>
                        </Pressable>
                    ))}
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
                            ..{" "}
                            <Text style={[parentDirectoryText, { color: theme.textMuted }]}>
                                (Carpeta anterior)
                            </Text>
                        </Text>
                    </Pressable>
                    {directories.map((name) => (
                        <Pressable
                            key={name}
                            style={directory}
                            onPress={() => onOpenDirectory(name)}
                        >
                            <Ionicons name="folder-outline" color={theme.textMuted} size={18} />
                            <Text style={[directoryText, { color: theme.text }]}>{name}</Text>
                            <Ionicons name="chevron-forward" color={theme.textMuted} size={18} />
                        </Pressable>
                    ))}
                </ScrollView>
            )}
        </View>
    );
}

function isRemoteDestination(action: DestinationOperationModalProps["action"], ftpEntryCount: number): boolean {
    if (action === "upload") {
        return true;
    }

    return (action === "move" || action === "copy") && ftpEntryCount > 0;
}

function getDirectories(entries: FtpEntry[] | FileSystemEntry[], remote: boolean): string[] {
    return entries.filter((entry) => {
        if (remote) {
            return "type" in entry && entry.type === "DIR";
        }

        return "isDirectory" in entry && entry.isDirectory();
    }).map(({ name }) => name);
}

export default function OperationDestinationModal(props: DestinationOperationModalProps) {
    const {
        backdrop, container, titleRow, title, pathRow, footer, create, createText, actions,
        cancel: operationDestinationCancel, cancelText, accept, acceptText: operationDestinationAcceptText
    } = OPERATION_DESTINATION;
    const {
        acceptDisabled = false,
        acceptText,
        action,
        onCancel,
        onClose,
        selectedCount,
        visible
    } = props;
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
    const [entries, setEntries] = useState<FtpEntry[] | FileSystemEntry[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [showRoots, setShowRoots] = useState<boolean>(false);
    const [showCreateDirectory, setShowCreateDirectory] = useState<boolean>(false);
    const isNavigating = useRef<boolean>(false);

    const loadDirectory = useCallback(async () => {
        setIsLoading(true);
        try {
            if (remoteDestination) {
                const result = await executeApiRequest((apiUtils) => apiUtils.getDirectory(dir), {
                    isBackground: true
                });
                if (result.success) {
                    setEntries(result.data.entries);
                }

                return;
            }

            const result = await executeLocalRequest(
                (localFileManager) => localFileManager.dir({ rootPath: root.path, path: dir }),
                { isBackground: true }
            );
            if (result.success) {
                setEntries(result.data.entries);
            }
        } finally {
            setIsLoading(false);
            isNavigating.current = false;
        }
    }, [dir, executeApiRequest, executeLocalRequest, remoteDestination, root.path]);

    useEffect(() => {
        if (visible) {
            void loadDirectory();
        }
    }, [loadDirectory, visible]);

    function selectRoot(nextRoot: StorageRoot) {
        if (isNavigating.current) {
            return;
        }

        isNavigating.current = true;
        setRoot(nextRoot);
        setDir(" ");
        setShowRoots(false);
    }

    function navigateTo(nextDir: string) {
        if (isNavigating.current) {
            return;
        }

        isNavigating.current = true;
        setDir(nextDir);
    }

    function openDirectory(name: string) {
        if (isNavigating.current) {
            return;
        }

        isNavigating.current = true;
        setDir((current) => (current === " " ? name : `${current}/${name}`));
    }

    function navigateToParent() {
        if (isNavigating.current) {
            return;
        }

        isNavigating.current = true;
        setDir((current) => {
            const paths = current.split("/").slice(0, -1);
            return paths.length > 0 ? paths.join("/") : " ";
        });
    }

    async function upload() {
        const result = await executeApiRequest(
            (apiUtils) => apiUtils.upload({ items: [...modifyLocalFile], remoteDir: dir }),
            { isBackground: true, showError: true }
        );
        if (result.success) {
            setFtpDirectory((current) =>
                current.dir === dir
                    ? { ...current, content: result.data.entries, version: result.data.version }
                    : current
            );
        }
    }

    async function download(destination: string) {
        const result = await executeApiRequest(
            (apiUtils) => apiUtils.download({
                items: [...modifyFtpFile],
                remoteDir: ftpSelectionDir,
                localRoot: root.path,
                localDir: dir
            }),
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
        const result = await executeApiRequest<RemoteCopyOperationResult | RemoteMoveOperationResult>(
            (apiUtils) => move
                ? apiUtils.moveEntries({ dir: ftpSelectionDir, entries: selectedEntries, destination: dir })
                : apiUtils.copyEntries({ dir: ftpSelectionDir, entries: selectedEntries, destination: dir }),
            { isBackground: true, showError: true }
        );
        if (result.success) {
            setFtpDirectory((current) => {
                const { changes, destination } = result.data;
                if (move && "source" in result.data && current.dir === ftpSelectionDir) {
                    const { source } = result.data;
                    return {
                        ...current,
                        content: current.content.filter(
                            ({ name }) => !changes.some(({ path }) => path === name)
                        ),
                        version: source.version
                    };
                }

                if (current.dir === dir) {
                    return {
                        ...current,
                        content: [
                            ...current.content,
                            ...changes.map(({ path, targetPath, type }) => ({ name: targetPath ?? path, type }))
                        ],
                        version: destination.version
                    };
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
            setFtpDirectory((current) =>
                current.dir === dir ? { ...current, content: createdEntries, version } : current
            );
            return;
        }

        const path = dir === " " ? root.path : `${root.path}/${dir}`;
        const update = content.find(({ path: updatePath }) => updatePath === path);
        if (update) {
            setEntries(update.entries);
        }
    }

    const directories = getDirectories(entries, remoteDestination);
    const roots = [internalRoot, ...externalRoots];
    const operationSelectedCount = selectedCount ?? (modifyLocalFile.length || modifyFtpFile.length);
    const actionLabel = ACTION_LABELS[action];

    return (
        <Modal animationType="fade" transparent visible={visible} onRequestClose={cancel}>
            <View style={backdrop}>
                <View
                    style={[
                        container,
                        { backgroundColor: theme.surface, borderColor: theme.border }
                    ]}
                >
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
                        <Pressable style={create} onPress={() => setShowCreateDirectory(true)}>
                            <Ionicons name="folder-open-outline" color={theme.text} size={18} />
                            <Text style={[createText, { color: theme.text }]}>Nueva carpeta</Text>
                        </Pressable>
                        <View style={actions}>
                            <Pressable style={operationDestinationCancel} onPress={cancel}>
                                <Text style={[cancelText, { color: theme.danger }]}>Cancelar</Text>
                            </Pressable>
                            <Pressable
                                disabled={acceptDisabled}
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
