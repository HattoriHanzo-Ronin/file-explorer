import React, { useEffect } from "react";
import { act, render } from "@testing-library/react-native";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import OperationProvider, { useOperationContext } from "../../src/components/operation-provider";
import { useAppStateContext } from "../../src/components/app-context-provider";
import AxiosApiClient from "../../src/utils/api/impl/axios-api-client";
import NativeLocalFileOperation from "../../src/utils/files/impl/native-local-file-operation";
import DatabaseStorage from "../../src/utils/storage/impl/database-storage";

const ROOT = { id: "internal", name: "Interno", path: "/storage", type: "INTERNAL" };
const CONTEXT = {
    activeStorageRoot: ROOT,
    externalRoots: [],
    isAuthenticated: true,
    localDirectory: { rootPath: ROOT.path, dir: " ", content: [] },
    modifyLocalFile: [],
    setActiveStorageRoot: jest.fn(),
    setExternalRoots: jest.fn(),
    setFtpDirectory: jest.fn(),
    setInternalRoot: jest.fn(),
    setIsAuthenticated: jest.fn(),
    setIsLoading: jest.fn(),
    setLastLocalDir: jest.fn(),
    setLastLocalRootId: jest.fn(),
    setLocalDirectory: jest.fn(),
    setModifyLocalFile: jest.fn(),
    setModifyFtpFile: jest.fn(),
    setPendingFtpDir: jest.fn(),
    setUser: jest.fn(),
    setViewMode: jest.fn(),
    viewMode: "LIST"
};

jest.mock("../../src/components/app-context-provider", () => ({ useAppStateContext: jest.fn() }));
jest.mock("../../src/components/dialog", () => () => null);
jest.mock("../../src/constants/api", () => ({ __esModule: true, default: "https://api.example.test" }));
jest.mock("../../src/utils/api/impl/axios-api-client");
jest.mock("../../src/utils/auth/impl/token-auth-manager");
jest.mock("../../src/utils/files/impl/native-local-file-operation");
jest.mock("../../src/utils/files/impl/native-remote-file-operation");
jest.mock("../../src/utils/operations/local-file-manager");
jest.mock("../../src/utils/operations/remote-file-manager");
jest.mock("../../src/utils/storage/impl/keychain-storage", () => jest.fn());
jest.mock("../../src/utils/storage/impl/database-storage");
jest.mock("../../src/utils/database/impl/native-database");
jest.mock("../../src/utils/thumbnails/impl/native-thumbnail-generator");
jest.mock("../../src/utils/sharing/impl/native-sharing");

function RemoteScreen(props: { active: boolean }) {
    const { active } = props;
    const { setFtpSocketActive } = useOperationContext();
    useEffect(() => {
        setFtpSocketActive(active);
        return () => setFtpSocketActive(false);
    }, [active, setFtpSocketActive]);
    return null;
}

describe("OperationProvider socket lifecycle", () => {
    const listeners = new Set<(state: AppStateStatus) => void>();
    const api = {
        restoreOperations: jest.fn(),
        clearSettledOperations: jest.fn(),
        refreshSocketSession: jest.fn(),
        suspendSocketSession: jest.fn(),
        addSocketReconnectListener: jest.fn((_listener: () => void) => jest.fn())
    };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        listeners.clear();
        AppState.currentState = "active";
        jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
            listeners.add(listener);
            return { remove: () => listeners.delete(listener) };
        });
        jest.mocked(useAppStateContext).mockReturnValue(CONTEXT as never);
        jest.mocked(AxiosApiClient).mockImplementation(() => api as never);
        jest.mocked(DatabaseStorage).mockImplementation(() => {
            return { get: async () => null, set: jest.fn() } as never;
        });
        jest.mocked(NativeLocalFileOperation).mockImplementation(() => {
            return {
                getInternalRoot: () => ROOT,
                getExternalRoots: async () => [],
                addStorageRootsChangeListener: () => jest.fn(),
                addChangeListener: () => jest.fn()
            } as never;
        });
        api.refreshSocketSession.mockResolvedValue({ success: false, error: { code: "NETWORK_ERROR" } });
    });

    afterEach(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    it("retries three times with short delays, then checks every fifteen seconds", async () => {
        await render(
            <OperationProvider>
                <RemoteScreen active />
            </OperationProvider>
        );
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(1);
        for (const delay of [1000, 2000, 3000, 15000, 15000]) {
            const calls = api.refreshSocketSession.mock.calls.length;
            await act(() => jest.advanceTimersByTimeAsync(delay - 1));
            expect(api.refreshSocketSession).toHaveBeenCalledTimes(calls);
            await act(() => jest.advanceTimersByTimeAsync(1));
            expect(api.refreshSocketSession).toHaveBeenCalledTimes(calls + 1);
        }
    });

    it("stops retries while suspended, reconnects on resume and renews a healthy session separately", async () => {
        await render(
            <OperationProvider>
                <RemoteScreen active />
            </OperationProvider>
        );
        await act(() => {
            AppState.currentState = "background";
            listeners.forEach((listener) => listener("background"));
        });
        await act(() => jest.advanceTimersByTimeAsync(30000));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(1);
        api.refreshSocketSession.mockResolvedValue({ success: true, data: undefined });
        await act(() => {
            AppState.currentState = "active";
            listeners.forEach((listener) => listener("active"));
        });
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(2);
        await act(() => jest.advanceTimersByTimeAsync(599999));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(2);
        await act(() => jest.advanceTimersByTimeAsync(1));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(3);
    });

    it("reconnects after disconnection and cancels retries when leaving the remote screen", async () => {
        api.refreshSocketSession.mockResolvedValue({ success: true, data: undefined });
        const view = await render(
            <OperationProvider>
                <RemoteScreen active />
            </OperationProvider>
        );
        const [reconnect] = api.addSocketReconnectListener.mock.lastCall!;
        await act(() => reconnect());
        await act(() => jest.advanceTimersByTimeAsync(1000));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(2);
        api.refreshSocketSession.mockResolvedValue({ success: false, error: { code: "NETWORK_ERROR" } });
        await act(() => reconnect());
        await act(() => jest.advanceTimersByTimeAsync(1000));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(3);
        await view.rerender(
            <OperationProvider>
                <RemoteScreen active={false} />
            </OperationProvider>
        );
        await act(() => jest.advanceTimersByTimeAsync(30000));
        expect(api.refreshSocketSession).toHaveBeenCalledTimes(3);
    });
});
