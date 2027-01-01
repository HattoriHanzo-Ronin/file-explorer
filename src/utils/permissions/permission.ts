/**
 * Application permission contract
 *
 * @author HattoriHanzo-Ronin
 */
export default interface Permission {
    /**
     * Ensures access to shared storage
     *
     * @returns Whether access is available
     */
    ensureStoragePermission(): Promise<boolean>;

    /**
     * Ensures permission to display notifications
     *
     * @returns Whether notifications are available
     */
    ensureNotificationPermission(): Promise<boolean>;
}
