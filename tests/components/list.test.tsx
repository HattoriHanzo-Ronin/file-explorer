import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import List from "../../src/components/list";
import { useAppContext } from "../../src/components/app-context-provider";

jest.mock("../../src/components/app-context-provider", () => ({ useAppContext: jest.fn() }));
jest.mock("../../src/components/operation-provider", () => ({ useOperationContext: () => ({}) }));
jest.mock("../../src/components/theme-provider", () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock("@react-native-vector-icons/ionicons", () => ({ Ionicons: () => null }));
jest.mock("react-native-gesture-handler", () => {
    return {
        GestureDetector: (props: React.PropsWithChildren) => props.children,
        useExclusiveGestures: jest.fn(),
        useLongPressGesture: jest.fn(),
        useTapGesture: jest.fn()
    };
});

const ENTRIES = [
    { name: "Report.TXT", type: "FILE" },
    { name: "report.csv", type: "FILE" },
    { name: "notes.txt", type: "FILE" },
    { name: "README", type: "FILE" },
    { name: "reports.txt", type: "DIR" }
] as const;

beforeEach(() => {
    jest.mocked(useAppContext).mockReturnValue({
        modifyFtpFile: [],
        modifyLocalFile: [],
        activeStorageRoot: { path: "/storage" },
        lastLocalDir: " ",
        ftpDirectory: { dir: " " },
        viewMode: "LIST",
        setViewMode: jest.fn()
    } as never);
});

test("filters the loaded directory immediately by name and extensions, and restores it when hidden", async () => {
    await render(
        <List
            dirContent={[...ENTRIES]}
            storage="ftp"
            selectAll={jest.fn()}
            doubleTapAction={jest.fn()}
            longPressAction={jest.fn()}
            oneTapAction={jest.fn()}
        />
    );
    expect(screen.queryByLabelText("Nombre del archivo")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "REPORT");
    expect(screen.getByText("Report.TXT")).toBeTruthy();
    expect(screen.queryByText("notes.txt")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Extensiones"));
    await fireEvent.press(screen.getByRole("checkbox", { name: ".txt" }));
    await fireEvent.press(screen.getByText("Aceptar"));
    expect(screen.getByText("Report.TXT")).toBeTruthy();
    expect(screen.queryByText("report.csv")).toBeNull();
    expect(screen.queryByText("reports.txt")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "");
    expect(screen.getByText("notes.txt")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "missing");
    expect(screen.getByText("No hay coincidencias")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    expect(screen.getByText("report.csv")).toBeTruthy();
    expect(screen.getByText("README")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    expect(screen.getByLabelText("Nombre del archivo").props.value).toBe("");
    expect(screen.getByText("Todas las extensiones")).toBeTruthy();
});

test("selects only visible results and resets filters when the directory changes", async () => {
    const context = jest.mocked(useAppContext)();
    jest.mocked(useAppContext).mockReturnValue({ ...context, modifyFtpFile: [{ path: "notes.txt", type: "FILE" }] });
    const selectAll = jest.fn();
    const props = {
        dirContent: [...ENTRIES],
        storage: "ftp" as const,
        selectAll,
        doubleTapAction: jest.fn(),
        longPressAction: jest.fn(),
        oneTapAction: jest.fn()
    };
    const view = await render(<List {...props} />);
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "report.csv");
    await fireEvent.press(screen.getByText("Seleccionar todo"));
    expect(selectAll).toHaveBeenCalledWith(true, [ENTRIES[1]]);
    jest.mocked(useAppContext).mockReturnValue({ ...context, ftpDirectory: { dir: "docs", content: [], version: "" } });
    await view.rerender(<List {...props} />);
    expect(screen.getByLabelText("Nombre del archivo").props.value).toBe("");
    expect(screen.getByText("README")).toBeTruthy();
});

test("keeps the chosen extension when matching files disappear and clears both filters together", async () => {
    const props = {
        dirContent: [...ENTRIES],
        storage: "ftp" as const,
        selectAll: jest.fn(),
        doubleTapAction: jest.fn(),
        longPressAction: jest.fn(),
        oneTapAction: jest.fn()
    };
    const view = await render(<List {...props} />);
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "report");
    await fireEvent.press(screen.getByLabelText("Extensiones"));
    await fireEvent.press(screen.getByRole("checkbox", { name: ".txt" }));
    await fireEvent.press(screen.getByText("Aceptar"));

    await view.rerender(<List {...props} dirContent={[ENTRIES[1]]} />);
    expect(screen.getByText("No hay coincidencias")).toBeTruthy();
    expect(screen.queryByText("report.csv")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Extensiones"));
    expect(screen.getByRole("checkbox", { name: ".txt" }).props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByText("Aceptar"));

    await fireEvent.press(screen.getByLabelText("Limpiar filtros"));
    expect(screen.getByLabelText("Nombre del archivo").props.value).toBe("");
    expect(screen.getByText("Todas las extensiones")).toBeTruthy();
    expect(screen.getByText("report.csv")).toBeTruthy();
});

test("recognizes selected local results using their absolute paths", async () => {
    const context = jest.mocked(useAppContext)();
    jest.mocked(useAppContext).mockReturnValue({
        ...context,
        lastLocalDir: "docs",
        modifyLocalFile: [{ path: "/storage/docs/report.txt", type: "file" }]
    });
    const entries = [
        { name: "report.txt", type: "file" as const, thumbnailPath: "/storage/docs/report.txt" },
        { name: "notes.txt", type: "file" as const, thumbnailPath: "/storage/docs/notes.txt" }
    ];
    const selectAll = jest.fn();
    await render(
        <List
            dirContent={entries}
            storage="local"
            selectAll={selectAll}
            doubleTapAction={jest.fn()}
            longPressAction={jest.fn()}
            oneTapAction={jest.fn()}
        />
    );
    await fireEvent.press(screen.getByLabelText("Buscar archivos"));
    await fireEvent.changeText(screen.getByLabelText("Nombre del archivo"), "report");
    await fireEvent.press(screen.getByText("Seleccionar todo"));
    expect(selectAll).toHaveBeenCalledWith(false, [entries[0]]);
    await fireEvent.press(screen.getByLabelText("Limpiar filtros"));
    await fireEvent.press(screen.getByText("Seleccionar todo"));
    expect(selectAll).toHaveBeenLastCalledWith(true, entries);
});
