import { NativeModules, PermissionsAndroid, Platform } from "react-native";
import type Permission from "../permission";
import type StoragePermissionModule from "../../../types/permissions";

/**
 * Provides permissions through React Native
 *
 * @author HattoriHanzo-Ronin
 */
export default class ReactNativePermission implements Permission {
    private readonly storagePermission = NativeModules.StoragePermission as StoragePermissionModule;

    async ensureStoragePermission() {
        const granted = await this.storagePermission.isExternalStorageManager();
        if (granted) {
            return true;
        }

        this.storagePermission.openAllFilesAccess();
        return false;
    }

    async ensureNotificationPermission() {
        if (Platform.OS !== "android" || Platform.Version < 33) {
            return true;
        }

        const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
        if (await PermissionsAndroid.check(permission)) {
            return true;
        }

        return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
    }
}
