import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, Text } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import Files from "../../../../src/app/ftp/files";
import { useAppContext } from "../../../../src/components/app-context-provider";
import List from "../../../../src/components/list";
import { useOperationContext } from "../../../../src/components/operation-provider";
import type { FtpDirectoryState } from "../../../../src/types/ftp";
import type { SocketNotification } from "../../../../src/types/socket-session";

const DIRECTORY: FtpDirectoryState = { dir: " ", content: [{ name: "old.txt", type: "FILE" }], version: "1" };
const NAVIGATION = { replace: jest.fn() };

jest.mock("@react-navigation/native", () => ({ useNavigation: jest.fn(), useIsFocused: jest.fn(() => true) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock("../../../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../../../src/components/list", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../../../src/components/loading-window", () => () => null);
jest.mock("../../../../src/components/operation-provider", () => ({ useOperationContext: jest.fn() }));
jest.mock("../../../../src/components/theme-provider", () => ({ useTheme: () => ({ mode: "dark" }) }));
jest.mock("../../../../src/hooks/use-back-button-event", () => () => undefined);

test.each([
    { code: "FTP_DIR_FAILED", keepsListing: true },
    { code: "NETWORK_ERROR", keepsListing: false }
])("handles $code without hiding the error", async ({ code, keepsListing }) => {
    const { useNavigation } = jest.requireMock("@react-navigation/native");
    useNavigation.mockReturnValue(NAVIGATION);
    const error = { code, message: "Error al listar el directorio" };
    const executeApiRequest = jest.fn().mockResolvedValue({ success: false, error });
    const setModifyFtpFile = jest.fn();
    const pendingStorageLoad = { current: "ftp" };
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest,
        addFtpChangeListener: () => jest.fn(),
        setFtpSocketActive: jest.fn()
    } as never);
    jest.mocked(useAppContext).mockImplementation(() => {
        const [ftpDirectory, setFtpDirectory] = React.useState<FtpDirectoryState>(DIRECTORY);
        return {
            ftpDirectory,
            setFtpDirectory,
            isAuthenticated: true,
            pendingFtpDir: null,
            pendingStorageLoad,
            setModifyFtpFile
        } as never;
    });
    jest.mocked(List).mockImplementation((props) => <Text>{props.dirContent.map(({ name }) => name).join(",")}</Text>);

    await render(<Files />);

    expect(executeApiRequest).toHaveBeenCalledWith(expect.any(Function), { isBackground: false, showError: true });
    if (keepsListing) {
        expect(screen.getByText("old.txt")).toBeTruthy();
        expect(setModifyFtpFile).not.toHaveBeenCalled();
    } else {
        expect(screen.queryByText("old.txt")).toBeNull();
        expect(setModifyFtpFile).toHaveBeenCalledWith([]);
    }
});

test("commits a remote path only after the target listing succeeds", async () => {
    const { useNavigation } = jest.requireMock("@react-navigation/native");
    useNavigation.mockReturnValue(NAVIGATION);
    const root: FtpDirectoryState = { dir: " ", content: [{ name: "docs", type: "DIR" }], version: "1" };
    const refreshedRoot: FtpDirectoryState = {
        ...root,
        content: [...root.content, ...DIRECTORY.content],
        version: "2"
    };
    const failure = { success: false, error: { code: "FTP_DIR_FAILED", message: "SFTP no disponible" } };
    let finishNavigation: ((result: typeof failure) => void) | undefined;
    let socketListener: ((change: SocketNotification) => void) | undefined;
    const getDirectory = jest
        .fn()
        .mockResolvedValueOnce({ success: true, data: { entries: root.content, version: root.version } })
        .mockReturnValueOnce(
            new Promise((resolve) => {
                finishNavigation = resolve;
            })
        )
        .mockResolvedValueOnce({
            success: true,
            data: { entries: refreshedRoot.content, version: refreshedRoot.version }
        })
        .mockResolvedValueOnce({ success: true, data: { entries: DIRECTORY.content, version: "3" } });
    const setModifyFtpFile = jest.fn();
    const pendingStorageLoad = { current: null };
    let visibleDirectory: FtpDirectoryState = root;
    jest.mocked(useAppContext).mockImplementation(() => {
        const [ftpDirectory, setFtpDirectory] = React.useState<FtpDirectoryState>(root);
        const [pendingFtpDir, setPendingFtpDir] = React.useState<string | null>(null);
        visibleDirectory = ftpDirectory;
        return {
            ftpDirectory,
            setFtpDirectory,
            isAuthenticated: true,
            pendingFtpDir,
            pendingStorageLoad,
            setPendingFtpDir,
            setModifyFtpFile
        } as never;
    });
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest(request: (api: { getDirectory: typeof getDirectory }) => unknown) {
            return request({ getDirectory });
        },
        addFtpChangeListener(listener: (change: SocketNotification) => void) {
            socketListener = listener;
            return jest.fn();
        },
        setFtpSocketActive: jest.fn()
    } as never);
    jest.mocked(List).mockImplementation((props) => {
        const { dirContent, doubleTapAction } = props;
        return (
            <>
                {dirContent.map(({ name, type }) => {
                    return (
                        <Text key={name} onPress={type === "DIR" ? () => doubleTapAction(name, type) : undefined}>
                            {name}
                        </Text>
                    );
                })}
            </>
        );
    });

    await render(<Files />);
    await fireEvent.press(screen.getByText("docs"));
    expect(visibleDirectory).toEqual(root);
    await act(() => {
        socketListener?.({ entity: "ftp", dir: " ", version: "2" });
    });
    expect(getDirectory.mock.calls).toEqual([[" "], ["docs"]]);
    await act(() => {
        finishNavigation?.(failure);
    });
    expect(visibleDirectory).toEqual(refreshedRoot);
    await fireEvent.press(screen.getByText("docs"));
    expect(visibleDirectory).toEqual({ dir: "docs", content: DIRECTORY.content, version: "3" });
    expect(getDirectory.mock.calls).toEqual([[" "], ["docs"], [" "], ["docs"]]);
});

test.each([true, false])("refreshes on resume only when the remote screen is focused: %s", async (isFocused) => {
    jest.mocked(useIsFocused).mockReturnValue(isFocused);
    const { useNavigation } = jest.requireMock("@react-navigation/native");
    useNavigation.mockReturnValue(NAVIGATION);
    const executeApiRequest = jest.fn().mockResolvedValue({
        success: true,
        data: { entries: DIRECTORY.content, version: DIRECTORY.version }
    });
    jest.mocked(useAppContext).mockReturnValue({
        ftpDirectory: DIRECTORY,
        setFtpDirectory: jest.fn(),
        isAuthenticated: true,
        pendingFtpDir: null,
        pendingStorageLoad: { current: null },
        setModifyFtpFile: jest.fn()
    } as never);
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest,
        addFtpChangeListener: () => jest.fn(),
        setFtpSocketActive: jest.fn()
    } as never);
    jest.mocked(List).mockImplementation(() => <></>);
    const subscription = jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: jest.fn() }));
    subscription.mockClear();
    const view = await render(<Files />);
    const [, onChange] = subscription.mock.calls[0];
    executeApiRequest.mockClear();
    await act(() => onChange("background"));
    expect(executeApiRequest).not.toHaveBeenCalled();
    await act(() => onChange("active"));
    expect(executeApiRequest).toHaveBeenCalledTimes(isFocused ? 1 : 0);
    if (isFocused) {
        expect(executeApiRequest).toHaveBeenCalledWith(expect.any(Function), { isBackground: true, showError: true });
    }

    await view.unmount();
    subscription.mockRestore();
    jest.mocked(useIsFocused).mockReturnValue(true);
});
