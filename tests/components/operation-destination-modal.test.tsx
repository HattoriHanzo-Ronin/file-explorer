import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

jest.mock("@react-native-vector-icons/ionicons", () => ({ Ionicons: () => null }));
jest.mock("../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../src/components/operation-provider", () => ({ useOperationContext: jest.fn() }));
jest.mock("../../src/components/theme-provider", () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock("../../src/components/breadcrumb", () => jest.fn());
jest.mock("../../src/components/create-directory-dialog", () => () => null);

import { useAppContext } from "../../src/components/app-context-provider";
import Breadcrumb from "../../src/components/breadcrumb";
import { useOperationContext } from "../../src/components/operation-provider";
import OperationDestinationModal from "../../src/components/operation-destination-modal";

test("copies FTP entries to the selected remote destination", async () => {
    const copyEntries = jest.fn().mockResolvedValue({
        success: true,
        data: {
            entries: [{ name: "file (1).jpg", type: "FILE", supportsThumbnail: true }],
            version: "2"
        }
    });
    const getDirectory = jest.fn().mockResolvedValue({ success: true, data: { entries: [], version: "1" } });
    const setFtpDirectory = jest.fn();
    jest.mocked(useAppContext).mockReturnValue({
        externalRoots: [],
        ftpSelectionDir: "source",
        internalRoot: { id: "internal", name: "Interno", path: "/storage", type: "INTERNAL" },
        modifyFtpFile: [{ path: "file.txt", type: "FILE" }],
        modifyLocalFile: [],
        setFtpDirectory,
        setLocalDirectory: jest.fn(),
        setModifyFtpFile: jest.fn(),
        setModifyLocalFile: jest.fn()
    } as never);
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest: (
            request: (api: { copyEntries: typeof copyEntries; getDirectory: typeof getDirectory }) => unknown
        ) => {
            return request({ copyEntries, getDirectory });
        },
        executeLocalRequest: jest.fn()
    } as never);

    await render(<OperationDestinationModal action="copy" visible onClose={jest.fn()} />);
    await fireEvent.press(screen.getByText("Copiar aquí"));

    expect(copyEntries).toHaveBeenCalledWith({
        dir: "source",
        destination: " ",
        entries: [{ name: "file.txt", type: "FILE" }]
    });
    const update = setFtpDirectory.mock.lastCall?.[0] as (current: object) => object;
    expect(update({ dir: " ", content: [{ name: "obsolete.txt", type: "FILE" }], version: "1" })).toEqual({
        dir: " ",
        content: [{ name: "file (1).jpg", type: "FILE", supportsThumbnail: true }],
        version: "2"
    });
});

test("applies the returned origin or destination listing after a remote move", async () => {
    const origin = { entries: [{ name: "remaining.jpg", type: "FILE" }], version: "2" };
    const destination = { entries: [{ name: "file (1).jpg", type: "FILE", supportsThumbnail: true }], version: "3" };
    const moveEntries = jest.fn().mockResolvedValue({ success: true, data: { origin, destination } });
    const getDirectory = jest.fn().mockResolvedValue({ success: true, data: { entries: [], version: "1" } });
    const setFtpDirectory = jest.fn();
    jest.mocked(useAppContext).mockReturnValue({
        externalRoots: [],
        ftpSelectionDir: "source",
        internalRoot: { id: "internal", name: "Interno", path: "/storage", type: "INTERNAL" },
        modifyFtpFile: [{ path: "file.jpg", type: "FILE" }],
        modifyLocalFile: [],
        setFtpDirectory,
        setLocalDirectory: jest.fn(),
        setModifyFtpFile: jest.fn(),
        setModifyLocalFile: jest.fn()
    } as never);
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest(
            request: (api: { moveEntries: typeof moveEntries; getDirectory: typeof getDirectory }) => unknown
        ) {
            return request({ moveEntries, getDirectory });
        },
        executeLocalRequest: jest.fn()
    } as never);

    await render(<OperationDestinationModal action="move" visible onClose={jest.fn()} />);
    await fireEvent.press(screen.getByText("Mover aquí"));
    const update = setFtpDirectory.mock.lastCall?.[0] as (current: object) => object;
    expect(update({ dir: "source", content: [], version: "1" })).toEqual({
        dir: "source",
        content: origin.entries,
        version: origin.version
    });
    expect(update({ dir: " ", content: [], version: "1" })).toEqual({
        dir: " ",
        content: destination.entries,
        version: destination.version
    });
    expect(update({ dir: "other", content: [], version: "1" })).toEqual({ dir: "other", content: [], version: "1" });
});

test("keeps the previous destination when a remote directory fails to list", async () => {
    const getDirectory = jest
        .fn()
        .mockResolvedValueOnce({ success: true, data: { entries: [{ name: "docs", type: "DIR" }], version: "1" } })
        .mockResolvedValueOnce({ success: false, error: { code: "FTP_DIR_FAILED", message: "No disponible" } })
        .mockResolvedValueOnce({ success: true, data: { entries: [], version: "2" } });
    jest.mocked(useAppContext).mockReturnValue({
        externalRoots: [],
        internalRoot: { id: "internal", name: "Interno", path: "/storage", type: "INTERNAL" },
        modifyFtpFile: [{ path: "file.txt", type: "FILE" }],
        modifyLocalFile: []
    } as never);
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest: (request: (api: { getDirectory: typeof getDirectory }) => unknown) => {
            return request({ getDirectory });
        }
    } as never);
    jest.mocked(Breadcrumb).mockImplementation((props) => <Text>{`Ruta: ${props.dir.trim() || "/"}`}</Text>);

    await render(<OperationDestinationModal action="copy" visible onClose={jest.fn()} />);
    await fireEvent.press(screen.getByText("docs"));
    expect(screen.getByText("Ruta: /")).toBeTruthy();
    await fireEvent.press(screen.getByText("docs"));
    expect(screen.getByText("Ruta: docs")).toBeTruthy();
    expect(getDirectory.mock.calls).toEqual([[" "], ["docs"], ["docs"]]);
});

test("ignores a listing from before the destination picker was closed and reopened", async () => {
    const root = { success: true, data: { entries: [{ name: "docs", type: "DIR" }], version: "1" } };
    const child = { success: true, data: { entries: [], version: "2" } };
    let finishOldRequest: ((result: typeof child) => void) | undefined;
    const getDirectory = jest
        .fn()
        .mockResolvedValueOnce(root)
        .mockReturnValueOnce(
            new Promise((resolve) => {
                finishOldRequest = resolve;
            })
        )
        .mockResolvedValueOnce(root);
    jest.mocked(useAppContext).mockReturnValue({
        externalRoots: [],
        internalRoot: { id: "internal", name: "Interno", path: "/storage", type: "INTERNAL" },
        modifyFtpFile: [{ path: "file.txt", type: "FILE" }],
        modifyLocalFile: []
    } as never);
    jest.mocked(useOperationContext).mockReturnValue({
        executeApiRequest(request: (api: { getDirectory: typeof getDirectory }) => unknown) {
            return request({ getDirectory });
        }
    } as never);
    jest.mocked(Breadcrumb).mockImplementation((props) => <Text>{`Ruta: ${props.dir.trim() || "/"}`}</Text>);
    const onClose = jest.fn();
    const view = await render(<OperationDestinationModal action="copy" visible onClose={onClose} />);
    await fireEvent.press(screen.getByText("docs"));
    await view.rerender(<OperationDestinationModal action="copy" visible={false} onClose={onClose} />);
    await view.rerender(<OperationDestinationModal action="copy" visible onClose={onClose} />);
    await act(() => {
        finishOldRequest?.(child);
    });

    expect(screen.getByText("Ruta: /")).toBeTruthy();
    expect(screen.getByText("docs")).toBeTruthy();
    expect(getDirectory.mock.calls).toEqual([[" "], ["docs"], [" "]]);
});
