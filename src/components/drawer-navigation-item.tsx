import { Pressable, Text } from "react-native";
import { useAppContext } from "./app-context-provider";
import { useTheme } from "./theme-provider";
import type { DrawerNavigationItemProps } from "../types/components";
import APP_STYLES from "../styles/app/style";

export default function DrawerNavigationItem(props: DrawerNavigationItemProps) {
    const { navigation, root, storage } = props;
    const {
        activeStorageRoot: { id: activeRootId },
        ftpDirectory: { dir: ftpDir },
        localDirectory: { dir: localDir },
        pendingStorageLoad,
        setActiveStorageRoot,
        setFtpDirectory,
        setLocalDirectory,
        setModifyFtpFile,
        setModifyLocalFile,
        setPendingFtpDir
    } = useAppContext();
    const { mode } = useTheme();
    const app = APP_STYLES[mode];
    const isFtp = !root;
    const label = root?.name ?? "Red";
    const isCurrentRoot = root?.id === activeRootId;
    const active = root ? storage === "local" && isCurrentRoot : storage === "ftp";

    function navigate() {
        setPendingFtpDir(null);
        if (root) {
            pendingStorageLoad.current = active && localDir === " " ? null : "local";
            setActiveStorageRoot(root);
            setLocalDirectory((current) => {
                return isCurrentRoot && current.dir === " " ? current : { rootPath: root.path, dir: " ", content: [] };
            });
            navigation.navigate("local");
        } else {
            pendingStorageLoad.current = "ftp";
            navigation.navigate("ftp", { screen: "login" });
        }

        navigation.closeDrawer();
        setModifyFtpFile([]);
        setModifyLocalFile([]);
        if (root && ftpDir !== " ") {
            setFtpDirectory({ dir: " ", content: [], version: "" });
        }
    }

    return (
        <Pressable style={[app.drawerItem, active && app.activeDrawerItem]} onPress={navigate}>
            <Text numberOfLines={isFtp ? 1 : 3} style={app.drawerItemText}>
                {label}
            </Text>
        </Pressable>
    );
}
