export default interface StoragePermissionModule {
    isExternalStorageManager(): Promise<boolean>;
    openAllFilesAccess(): void;
}
