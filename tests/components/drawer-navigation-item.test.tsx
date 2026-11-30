import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { useAppContext } from "../../src/components/app-context-provider";
import DrawerNavigationItem from "../../src/components/drawer-navigation-item";
import type { FileSystemEntry, StorageRoot } from "../../src/types/files";

const INTERNAL_ROOT: StorageRoot = { id: "internal", name: "Internal", path: "/storage", type: "INTERNAL" };

jest.mock("../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../src/components/theme-provider", () => ({ useTheme: () => ({ mode: "dark" }) }));

test.each([" ", "docs"])("opens the selected storage root from directory %j", async (dir) => {
    const content = [{ name: "file.txt" }] as FileSystemEntry[];
    const localDirectory = { rootPath: INTERNAL_ROOT.path, dir, content };
    const context = {
        activeStorageRoot: INTERNAL_ROOT,
        ftpDirectory: { dir: "remote", content: [{ name: "remote.txt", type: "FILE" }], version: "1" },
        localDirectory,
        pendingStorageLoad: { current: null },
        setActiveStorageRoot: jest.fn(),
        setFtpDirectory: jest.fn(),
        setLocalDirectory: jest.fn(),
        setModifyFtpFile: jest.fn(),
        setModifyLocalFile: jest.fn(),
        setPendingFtpDir: jest.fn()
    };
    const navigation = { closeDrawer: jest.fn(), navigate: jest.fn() };
    jest.mocked(useAppContext).mockReturnValue(context as never);
    await render(<DrawerNavigationItem navigation={navigation as never} root={INTERNAL_ROOT} storage="local" />);

    await fireEvent.press(screen.getByText(INTERNAL_ROOT.name));

    expect(navigation.navigate).toHaveBeenCalledWith("local");
    expect(navigation.closeDrawer).toHaveBeenCalled();
    expect(context.setActiveStorageRoot).toHaveBeenCalledWith(INTERNAL_ROOT);
    expect(context.setModifyFtpFile).toHaveBeenCalledWith([]);
    expect(context.setModifyLocalFile).toHaveBeenCalledWith([]);
    expect(context.setFtpDirectory).toHaveBeenCalledWith({ dir: " ", content: [], version: "" });
    const updateDirectory = context.setLocalDirectory.mock.calls[0][0];
    if (dir === " ") {
        expect(context.pendingStorageLoad.current).toBeNull();
        expect(updateDirectory(localDirectory)).toBe(localDirectory);
    } else {
        expect(context.pendingStorageLoad.current).toBe("local");
        expect(updateDirectory(localDirectory)).toEqual({ ...localDirectory, dir: " ", content: [] });
    }
});
