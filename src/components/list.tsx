import { memo, useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import {
    GestureDetector,
    useExclusiveGestures,
    useLongPressGesture,
    useTapGesture
} from "react-native-gesture-handler";
import { useAppContext } from "./app-context-provider";
import { useOperationContext } from "./operation-provider";
import type {
    ContentCardProps,
    ContentThumbnailProps,
    FileContent,
    ListProps,
    ThumbnailState
} from "../types/components";
import type { ListViewMode } from "../types/ui";
import type { FileIcons } from "../types/files";
import { CONTENT_CARD, FILE_LIST, FILE_SEARCH } from "../styles/components/style";
import { useTheme } from "./theme-provider";
import FileUtils from "../utils/file-utils";
import FileSearch from "./file-search";
import { FILE_SEARCH_TEXTS } from "../constants/ui";

const FILE_ICONS: FileIcons = {
    dir: require("../../assets/images/folder.webp"),
    file: require("../../assets/images/file.webp"),
    image: require("../../assets/images/image.webp"),
    video: require("../../assets/images/video.webp"),
    audio: require("../../assets/images/audio.webp"),
    compress: require("../../assets/images/compress.webp"),
    pdf: require("../../assets/images/pdf.webp"),
    word: require("../../assets/images/word.webp"),
    excel: require("../../assets/images/excel.webp"),
    power: require("../../assets/images/power.webp"),
    apk: require("../../assets/images/apk.webp"),
    exe: require("../../assets/images/exe.webp"),
    code: require("../../assets/images/code.webp"),
    text: require("../../assets/images/text.webp"),
    system: require("../../assets/images/system.webp")
};
const THUMBNAIL_RETRY_TIME = 2000;
const MAX_TAP_DISTANCE = 10;
const DEFAULT_THUMBNAIL: ThumbnailState = { isLoading: false, source: null };
const LOADING_THUMBNAIL: ThumbnailState = { isLoading: true, source: null };

function useContentThumbnail(content: FileContent, storage: "local" | "ftp", fileType: keyof FileIcons) {
    const { ftpDirectory } = useAppContext();
    const { executeApiRequest, thumbnailGenerator } = useOperationContext();
    const localThumbnailPath = "thumbnailPath" in content ? content.thumbnailPath : undefined;
    const supportsFtpThumbnail = "supportsThumbnail" in content && content.supportsThumbnail === true;
    const canGenerateLocalThumbnail = fileType === "image" || fileType === "video";
    const mode = getThumbnailMode(storage, localThumbnailPath, canGenerateLocalThumbnail, supportsFtpThumbnail);
    const remoteDir = storage === "ftp" ? ftpDirectory.dir : undefined;
    const [thumbnail, setThumbnail] = useState<ThumbnailState>(() => (mode ? LOADING_THUMBNAIL : DEFAULT_THUMBNAIL));

    async function handleError() {
        if (mode !== "FTP") {
            setThumbnail(DEFAULT_THUMBNAIL);
            return;
        }

        let invalidToken = false;
        const result = await executeApiRequest(
            async (apiClient) => {
                const response = await apiClient.getThumbnail({ dir: remoteDir, name: content.name });
                if (!response.success && response.error.code === "INVALID_TOKEN") {
                    invalidToken = true;
                }

                return response;
            },
            { isBackground: true }
        );
        if (invalidToken && result.success && result.data.status === "AVAILABLE") {
            const { headers, uri } = result.data;
            if (uri) {
                setThumbnail({ isLoading: false, source: { uri, headers } });
                return;
            }
        }

        setThumbnail(DEFAULT_THUMBNAIL);
    }

    useEffect(() => {
        let cancelled = false;
        let retry: ReturnType<typeof setTimeout> | undefined;
        setThumbnail((current) => {
            return mode ? (current.isLoading && !current.source ? current : LOADING_THUMBNAIL) : DEFAULT_THUMBNAIL;
        });

        async function loadFtpThumbnail() {
            const result = await executeApiRequest(
                (apiClient) => apiClient.getThumbnail({ dir: remoteDir, name: content.name }),
                { isBackground: true }
            );
            if (cancelled) {
                return;
            }

            if (!result.success || result.data.status === "UNAVAILABLE") {
                setThumbnail(DEFAULT_THUMBNAIL);
                return;
            }

            const { headers, status, uri } = result.data;
            if (status === "AVAILABLE" && uri) {
                setThumbnail({ isLoading: false, source: { uri, headers } });
            }

            if (status === "PENDING") {
                retry = setTimeout(() => void loadFtpThumbnail(), THUMBNAIL_RETRY_TIME);
            }
        }

        if (mode === "LOCAL" && localThumbnailPath) {
            void thumbnailGenerator.generate(localThumbnailPath).then(
                (uri) => {
                    if (!cancelled) {
                        setThumbnail(uri ? { isLoading: false, source: { uri } } : DEFAULT_THUMBNAIL);
                    }
                },
                () => {
                    if (!cancelled) {
                        setThumbnail(DEFAULT_THUMBNAIL);
                    }
                }
            );
        }

        if (mode === "FTP") {
            void loadFtpThumbnail();
        }

        return () => {
            cancelled = true;
            if (retry) {
                clearTimeout(retry);
            }
        };
    }, [content.name, executeApiRequest, localThumbnailPath, mode, remoteDir, thumbnailGenerator]);

    return {
        handleError,
        imageSource: thumbnail.source ?? FILE_ICONS[fileType],
        isLoading: thumbnail.isLoading
    };
}

function getThumbnailMode(
    storage: "local" | "ftp",
    localPath: string | undefined,
    canGenerateLocal: boolean,
    supportsFtp: boolean
): "LOCAL" | "FTP" | null {
    if (storage === "local" && localPath && canGenerateLocal) {
        return "LOCAL";
    }

    return storage === "ftp" && supportsFtp ? "FTP" : null;
}

function getColumnCount(viewMode: ListViewMode): number {
    if (viewMode === "LIST") {
        return 2;
    }

    return viewMode === "SMALL_ICONS" ? 4 : 3;
}

function getContentCardStyle(viewMode: ListViewMode) {
    const { list, small, large } = CONTENT_CARD;
    if (viewMode === "LIST") {
        return list;
    }

    return viewMode === "SMALL_ICONS" ? small : large;
}

function getThumbnailStyles(viewMode: ListViewMode) {
    const { iconList, thumbnailList, iconSmall, thumbnailSmall, iconLarge, thumbnailLarge } = CONTENT_CARD;
    if (viewMode === "LIST") {
        return { icon: iconList, thumbnail: thumbnailList };
    }

    return viewMode === "SMALL_ICONS"
        ? { icon: iconSmall, thumbnail: thumbnailSmall }
        : { icon: iconLarge, thumbnail: thumbnailLarge };
}

function ContentCard(props: ContentCardProps) {
    const { selected: contentCardSelected, listText, text } = CONTENT_CARD;
    const { content, doubleTapAction, longPressAction, oneTapAction, selected, storage, viewMode } = props;
    const { theme } = useTheme();
    const tap = useTapGesture({
        maxDistance: MAX_TAP_DISTANCE,
        numberOfTaps: 1,
        onActivate: oneTapAction,
        runOnJS: true
    });
    const doubleTap = useTapGesture({
        maxDistance: MAX_TAP_DISTANCE,
        numberOfTaps: 2,
        onActivate: doubleTapAction,
        runOnJS: true
    });
    const longPress = useLongPressGesture({
        maxDistance: MAX_TAP_DISTANCE,
        minDuration: 200,
        onActivate: longPressAction,
        runOnJS: true
    });
    const gestures = useExclusiveGestures(doubleTap, tap, longPress);

    return (
        <GestureDetector gesture={gestures}>
            <View style={[getContentCardStyle(viewMode), selected && contentCardSelected]}>
                <ContentThumbnail content={content} storage={storage} viewMode={viewMode} />
                <Text
                    numberOfLines={viewMode === "LIST" ? 2 : 3}
                    style={[viewMode === "LIST" ? listText : text, { color: theme.text }]}
                >
                    {content.name}
                </Text>
            </View>
        </GestureDetector>
    );
}

const ContentThumbnail = memo(function Thumbnail(props: ContentThumbnailProps) {
    const { content, storage, viewMode } = props;
    const { theme } = useTheme();
    const fileType = content.type.toLocaleLowerCase() === "file" ? FileUtils.getTypeFile(content.name) : "dir";
    const { handleError, imageSource, isLoading } = useContentThumbnail(content, storage, fileType);
    const { icon, thumbnail } = getThumbnailStyles(viewMode);

    return (
        <View style={thumbnail}>
            {isLoading ? (
                <ActivityIndicator color={theme.accent} size="large" />
            ) : (
                <Image resizeMode="cover" style={icon} source={imageSource} onError={() => void handleError()} />
            )}
            {!isLoading && fileType === "video" && (
                <View pointerEvents="none" style={CONTENT_CARD.videoOverlay}>
                    <Ionicons name="play" size={20} color="white" />
                </View>
            )}
        </View>
    );
});

export default function List<T extends FileContent>(props: ListProps<T>) {
    const {
        toolbar,
        toolbarLeft,
        selectAll: fileListSelectAll,
        selectAllText,
        selectAllIcon,
        viewActions,
        viewButton,
        activeViewButton,
        content
    } = FILE_LIST;
    const { dirContent, doubleTapAction, longPressAction, oneTapAction, selectAll, storage } = props;
    const { theme } = useTheme();
    const { modifyFtpFile, modifyLocalFile, activeStorageRoot, lastLocalDir, ftpDirectory, setViewMode, viewMode } =
        useAppContext();
    const { toggle, empty } = FILE_SEARCH_TEXTS;
    const columnCount = getColumnCount(viewMode);
    const selectionCount = storage === "ftp" ? modifyFtpFile.length : modifyLocalFile.length;
    const [searchVisible, setSearchVisible] = useState<boolean>(false);
    const [searchName, setSearchName] = useState<string>("");
    const [selectedExtensions, setSelectedExtensions] = useState<string[]>([]);
    const directory = storage === "ftp" ? ftpDirectory.dir : `${activeStorageRoot.path}/${lastLocalDir}`;
    const extensions = [
        ...new Set([
            ...selectedExtensions,
            ...dirContent
                .filter(({ type }) => type.toLocaleLowerCase() === "file")
                .map(({ name }) => FileUtils.getExtension(name))
        ])
    ].sort();
    const query = searchName.trim().toLocaleLowerCase();
    const filteredContent = dirContent.filter(({ name, type }) => {
        return (
            !searchVisible ||
            (name.toLocaleLowerCase().includes(query) &&
                (selectedExtensions.length === 0 ||
                    (type.toLocaleLowerCase() === "file" && selectedExtensions.includes(FileUtils.getExtension(name)))))
        );
    });
    const allSelected = filteredContent.length > 0 && filteredContent.every(isSelected);
    const clearSearch = useCallback(() => {
        setSearchName("");
        setSelectedExtensions([]);
    }, []);

    useEffect(clearSearch, [directory, clearSearch]);

    function isSelected(entry: FileContent): boolean {
        const { name } = entry;
        if (storage === "ftp") {
            return modifyFtpFile.some(({ path }) => path === name);
        }

        const currentDir = lastLocalDir === " " ? "" : `${lastLocalDir}/`;
        const absolutePath = `${activeStorageRoot.path}/${currentDir}${name}`;
        return modifyLocalFile.some(({ path }) => path === absolutePath);
    }

    function toggleSearch(): void {
        if (searchVisible) {
            clearSearch();
        }

        setSearchVisible((current) => !current);
    }

    const showSelectAll = selectionCount > 0;

    const searchControls = searchVisible && (
        <FileSearch
            name={searchName}
            extensions={extensions}
            selectedExtensions={selectedExtensions}
            onNameChange={setSearchName}
            onExtensionsChange={setSelectedExtensions}
            onClear={clearSearch}
        />
    );

    return (
        <>
            <View style={toolbar}>
                <View style={toolbarLeft}>
                    {showSelectAll && (
                        <Pressable style={fileListSelectAll} onPress={() => selectAll(!allSelected, filteredContent)}>
                            <Text style={[selectAllText, { color: theme.text }]}>Seleccionar todo</Text>
                            {allSelected ? (
                                <Ionicons style={selectAllIcon} name="checkbox-outline" color={theme.text} size={20} />
                            ) : (
                                <Ionicons style={selectAllIcon} name="square-outline" color={theme.text} size={20} />
                            )}
                        </Pressable>
                    )}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={toggle}
                        accessibilityState={{ selected: searchVisible }}
                        onPress={toggleSearch}
                        style={[viewButton, searchVisible && { backgroundColor: theme.accentMuted }]}
                    >
                        <Ionicons name="search-outline" color={theme.text} size={22} />
                    </Pressable>
                </View>
                <View style={viewActions}>
                    <Pressable
                        style={[viewButton, viewMode === "LIST" && activeViewButton]}
                        onPress={() => setViewMode("LIST")}
                    >
                        <Ionicons name="list-outline" color={theme.text} size={26} />
                    </Pressable>
                    <Pressable
                        style={[viewButton, viewMode === "SMALL_ICONS" && activeViewButton]}
                        onPress={() => setViewMode("SMALL_ICONS")}
                    >
                        <Ionicons name="apps-outline" color={theme.text} size={20} />
                    </Pressable>
                    <Pressable
                        style={[viewButton, viewMode === "LARGE_ICONS" && activeViewButton]}
                        onPress={() => setViewMode("LARGE_ICONS")}
                    >
                        <Ionicons name="grid-outline" color={theme.text} size={20} />
                    </Pressable>
                </View>
            </View>
            {searchControls}
            <FlatList
                key={viewMode}
                style={content}
                data={[...filteredContent].sort(({ name: aName }, { name: bName }) => {
                    return aName.localeCompare(bName, undefined, { numeric: true });
                })}
                ListEmptyComponent={
                    searchVisible ? (
                        <Text style={[FILE_SEARCH.empty, { color: theme.textMuted }]}>{empty}</Text>
                    ) : undefined
                }
                initialNumToRender={12}
                numColumns={columnCount}
                renderItem={({ item }) => {
                    return (
                        <ContentCard
                            content={item}
                            storage={storage}
                            doubleTapAction={() => doubleTapAction(item.name, item.type)}
                            longPressAction={() => longPressAction(item.name, item.type)}
                            oneTapAction={() => oneTapAction(item.name, item.type)}
                            selected={isSelected(item)}
                            viewMode={viewMode}
                        />
                    );
                }}
                keyExtractor={({ name, type }) => `${type}:${name}`}
            />
        </>
    );
}
