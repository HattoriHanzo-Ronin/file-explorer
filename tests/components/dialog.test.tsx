import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import AppDialog from "../../src/components/dialog";
import UiUtils from "../../src/utils/ui-utils";

jest.mock("../../src/components/theme-provider", () => ({ useTheme: () => ({ theme: {} }) }));

test("displays an error and its details in an acknowledgement dialog", async () => {
    const close = jest.fn();
    const title = UiUtils.formatMessage({ message: "Error", details: [{ message: "Detalle" }] });
    await render(<AppDialog visible title={title} onAccept={close} />);
    expect(screen.getByText("Error.\nDetalle.")).toBeTruthy();
    expect(screen.queryByText("Cancelar")).toBeNull();
    await fireEvent.press(screen.getByText("Aceptar"));
    expect(close).toHaveBeenCalledTimes(1);
});
