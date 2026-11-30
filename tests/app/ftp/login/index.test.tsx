import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import Login from "../../../../src/app/ftp/login";
import { useAppContext } from "../../../../src/components/app-context-provider";
import { useOperationContext } from "../../../../src/components/operation-provider";

const mockNavigation = { replace: jest.fn() };

jest.mock("@react-navigation/native", () => ({ useNavigation: () => mockNavigation }));
jest.mock("@react-native-vector-icons/ionicons", () => ({ Ionicons: () => null }));
jest.mock("../../../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../../../src/components/operation-provider", () => ({ useOperationContext: jest.fn() }));
jest.mock("../../../../src/components/theme-provider", () => ({ useTheme: () => ({ mode: "dark", theme: {} }) }));

test("allows submitting the same credentials again after a failed login", async () => {
    const login = jest.fn().mockResolvedValue({ success: false });
    const restoreSessionResult = jest.fn().mockResolvedValue({ success: false });
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: false, isLoading: true } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authUtils: { login, restoreSessionResult } } as never);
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
    mockNavigation.replace.mockClear();
    const restoreSessionResult = jest
        .fn()
        .mockResolvedValueOnce({ success: false, error: { code: "NETWORK_ERROR" } })
        .mockResolvedValueOnce({ success: true });
    jest.mocked(useAppContext).mockReturnValue({ isAuthenticated: true } as never);
    jest.mocked(useOperationContext).mockReturnValue({ authUtils: { restoreSessionResult } } as never);
    await render(<Login />);

    expect(mockNavigation.replace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Reintentar sesión guardada"));

    expect(restoreSessionResult).toHaveBeenCalledTimes(2);
    expect(mockNavigation.replace).toHaveBeenCalledTimes(1);
    expect(mockNavigation.replace).toHaveBeenCalledWith("files");
    expect(screen.queryByText("Reintentar sesión guardada")).toBeNull();
});
