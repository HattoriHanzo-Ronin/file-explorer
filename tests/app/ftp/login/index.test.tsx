import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { LoginRequest } from "../../../../src/types/auth";
import type AuthManager from "../../../../src/utils/auth/auth-manager";
import Login from "../../../../src/app/ftp/login";
import { useAppContext } from "../../../../src/components/app-context-provider";
import { useOperationContext } from "../../../../src/components/operation-provider";

const MOCK_NAVIGATION = { replace: jest.fn() };

jest.mock("@react-navigation/native", () => ({ useNavigation: () => MOCK_NAVIGATION }));
jest.mock("@react-native-vector-icons/ionicons", () => ({ Ionicons: () => null }));
jest.mock("../../../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../../../src/components/operation-provider", () => ({ useOperationContext: jest.fn() }));
jest.mock("../../../../src/components/theme-provider", () => ({ useTheme: () => ({ mode: "dark", theme: {} }) }));

test("allows submitting the same credentials again after a failed login", async () => {
    const login = jest.fn().mockResolvedValue({ success: false });
    const restoreSessionResult = jest.fn().mockResolvedValue({ success: false });
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: false, isLoading: true } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authManager: { login, restoreSessionResult } } as never);
    await render(<Login />);
    const [username, password] = screen.getAllByDisplayValue("");
    await fireEvent.changeText(username, "ronin");
    await fireEvent.changeText(password, "secret");

    await fireEvent.press(screen.getByText("Iniciar sesión"));
    await fireEvent.press(screen.getByText("Iniciar sesión"));

    expect(login.mock.calls).toEqual([
        [{ username: "ronin", password: "secret" }],
        [{ username: "ronin", password: "secret" }]
    ]);
});

test("waits for a successful restore before opening FTP with a saved session", async () => {
    MOCK_NAVIGATION.replace.mockClear();
    let completeRestore: ((result: Awaited<ReturnType<AuthManager["restoreSessionResult"]>>) => void) | undefined;
    const restoreSessionResult = jest
        .fn()
        .mockResolvedValueOnce({ success: false, error: { code: "NETWORK_ERROR" } })
        .mockReturnValueOnce(
            new Promise((resolve) => {
                completeRestore = resolve;
            })
        );
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: true } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authManager: { restoreSessionResult } } as never);
    await render(<Login />);

    expect(MOCK_NAVIGATION.replace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Reintentar sesión guardada"));

    expect(restoreSessionResult).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(MOCK_NAVIGATION.replace).not.toHaveBeenCalled();
    await act(() => completeRestore?.({ success: true }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(MOCK_NAVIGATION.replace).toHaveBeenCalledTimes(1);
    expect(MOCK_NAVIGATION.replace).toHaveBeenCalledWith("files");
    expect(screen.queryByText("Reintentar sesión guardada")).toBeNull();
});

test("shows the login indicator until the credentials request completes", async () => {
    let completeLogin: ((result: Awaited<ReturnType<AuthManager["login"]>>) => void) | undefined;
    const login = jest.fn((_credentials: LoginRequest) => {
        return new Promise<Awaited<ReturnType<AuthManager["login"]>>>((resolve) => {
            completeLogin = resolve;
        });
    });
    const restoreSessionResult = jest.fn().mockResolvedValue({ success: false });
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: false } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authManager: { login, restoreSessionResult } } as never);
    await render(<Login />);
    await fireEvent.press(screen.getByText("Iniciar sesión"));
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("Iniciar sesión")).toBeNull();
    await act(() => completeLogin?.({ success: false }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("Iniciar sesión")).toBeTruthy();
});

test.each([
    { success: true },
    { success: false, error: { code: "NETWORK_ERROR", message: "Servidor no disponible" } }
] as const)("shows the indicator while restoring a session: $success", async (result) => {
    MOCK_NAVIGATION.replace.mockClear();
    let completeRestore: ((response: Awaited<ReturnType<AuthManager["restoreSessionResult"]>>) => void) | undefined;
    const restoreSessionResult = jest.fn(() => {
        return new Promise<Awaited<ReturnType<AuthManager["restoreSessionResult"]>>>((resolve) => {
            completeRestore = resolve;
        });
    });
    const login = jest.fn();
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: true } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authManager: { login, restoreSessionResult } } as never);
    await render(<Login />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("Iniciar sesión")).toBeNull();
    expect(MOCK_NAVIGATION.replace).not.toHaveBeenCalled();
    const [, password] = screen.getAllByDisplayValue("");
    await fireEvent(password, "submitEditing");
    expect(login).not.toHaveBeenCalled();
    await act(() => completeRestore?.(result));
    expect(screen.queryByRole("progressbar")).toBeNull();
    if (result.success) {
        expect(MOCK_NAVIGATION.replace).toHaveBeenCalledWith("files");
    } else {
        expect(MOCK_NAVIGATION.replace).not.toHaveBeenCalled();
        expect(screen.getByText("Iniciar sesión")).toBeTruthy();
        expect(screen.getByText("Reintentar sesión guardada")).toBeTruthy();
    }
});
