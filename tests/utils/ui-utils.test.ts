import UiUtils from "../../src/utils/ui-utils";
import type { FileOperationSnapshot } from "../../src/types/file-operations";
import { AppState, ToastAndroid } from "react-native";

function operation(overrides: Partial<FileOperationSnapshot>): FileOperationSnapshot {
    return {
        id: "operation-1",
        operation: "DOWNLOAD",
        status: "PENDING",
        revision: 1,
        bytesTransferred: 0,
        totalBytes: 0,
        remoteDir: "",
        destinationDir: "",
        localDir: "",
        ...overrides
    };
}

describe("foreground operation messages", () => {
    afterEach(() => jest.restoreAllMocks());

    it("shows one start and one completion for each operation", () => {
        const show = jest.spyOn(UiUtils, "showNotice").mockImplementation();
        const showError = jest.spyOn(UiUtils, "showMessage").mockImplementation();
        const listener = UiUtils.createFileOperationMessageListener();
        listener(operation({}));
        listener(operation({ status: "RUNNING", revision: 2 }));
        listener(operation({ status: "COMPLETED", revision: 3 }));
        listener(operation({ status: "COMPLETED", revision: 3 }));
        listener(operation({ id: "operation-2", operation: "LOCAL_COPY" }));
        listener(operation({ id: "operation-2", operation: "LOCAL_COPY", status: "COMPLETED", revision: 2 }));
        expect(show.mock.calls.map(([message]) => message)).toEqual([
            "Operación en curso",
            "Descarga completada",
            "Operación en curso",
            "Copia completada"
        ]);
        expect(showError).not.toHaveBeenCalled();
    });

    it("shows cancellation and silent failures without duplicating API validation errors", () => {
        const show = jest.spyOn(UiUtils, "showMessage").mockImplementation();
        const notice = jest.spyOn(UiUtils, "showNotice").mockImplementation();
        const listener = UiUtils.createFileOperationMessageListener();
        listener(operation({ status: "CANCELLED" }));
        listener(operation({ id: "failed", status: "FAILED" }));
        listener(
            operation({
                id: "validation",
                operation: "REMOTE_RENAME",
                status: "FAILED",
                error: { code: "VALIDATION_FAILED", message: "No válido" }
            })
        );
        expect(notice).toHaveBeenCalledWith("Operación cancelada");
        expect(show.mock.calls.map(([{ message }]) => message)).toEqual(["No se pudo completar la operación"]);
    });
});

describe("application messages", () => {
    afterEach(() => jest.restoreAllMocks());

    it("formats the message and each detail as separate sentences", () => {
        expect(
            UiUtils.formatMessage({
                message: "Error de validación.",
                details: [{ message: "Primer detalle" }, { message: "Segundo detalle." }]
            })
        ).toBe("Error de validación.\nPrimer detalle.\nSegundo detalle.");
    });

    it("delivers messages only while the app is active", () => {
        const listener = jest.fn();
        const toast = jest.spyOn(ToastAndroid, "show").mockImplementation();
        const remove = UiUtils.addMessageListener(listener);
        const originalState = Object.getOwnPropertyDescriptor(AppState, "currentState");
        Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
        UiUtils.showMessage({ code: "INVALID_TOKEN", message: "Token inválido" });
        const connectionError = { code: "NETWORK_ERROR", message: "No se pudo conectar con el servidor" };
        UiUtils.showMessage(connectionError);
        UiUtils.showNotice("Operación en curso");
        Object.defineProperty(AppState, "currentState", { configurable: true, value: "background" });
        UiUtils.showMessage({ message: "Background" });
        UiUtils.showNotice("Background");
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(connectionError);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledWith("Operación en curso", ToastAndroid.SHORT);
        if (originalState) {
            Object.defineProperty(AppState, "currentState", originalState);
        }

        remove();
    });
});
