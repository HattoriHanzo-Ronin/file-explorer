import { Pressable, Text } from "react-native";
import { useAppContext } from "./app-context-provider";
import { useTheme } from "./theme-provider";
import type { DrawerNavigationItemProps } from "../types/components";
import { APP_STYLES } from "../styles/app/style";
import { handleNavigationPress, openStorage } from "../utils/navigation-utils";

export default function DrawerNavigationItem(props: DrawerNavigationItemProps) {
    const { navigation, root, storage } = props;
    const context = useAppContext();
    const { activeStorageRoot, localDirectory, pendingStorageLoad } = context;
    const { mode } = useTheme();
    const app = APP_STYLES[mode];
    const isFtp = !root;
    const label = root?.name ?? "Red";
    const active = root ? storage === "local" && activeStorageRoot.id === root.id : storage === "ftp";

    function navigate() {
        if (root) {
            pendingStorageLoad.current = active && localDirectory.dir === " " ? null : "local";
            openStorage(context, root);
            navigation.navigate("local");
            navigation.closeDrawer();
            handleNavigationPress(context, "local");
            return;
        }

        pendingStorageLoad.current = "ftp";
        navigation.navigate("ftp", { screen: "login" });
        navigation.closeDrawer();
        handleNavigationPress(context, "ftp");
    }

    return (
        <Pressable style={[app.drawerItem, active && app.activeDrawerItem]} onPress={navigate}>
            <Text numberOfLines={isFtp ? 1 : 3} style={app.drawerItemText}>
                {label}
            </Text>
        </Pressable>
    );
}
