import { describe, expect, it, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DevicePicker } from "./DevicePicker";

const DEVICES = [
  { id: 1, name: "Keyboard" },
  { id: 2, name: "Nano X" },
];

const ignore = () => {
  // Nothing is picked.
};

describe("DevicePicker", () => {
  it("says it is looking until the devices are listed", () => {
    render(
      <DevicePicker
        devices={undefined}
        onValueChange={ignore}
        value={undefined}
      />,
    );
    expect(screen.getByText("Looking for devices…")).toBeInTheDocument();
  });

  it("says when no device fits", () => {
    render(
      <DevicePicker devices={[]} onValueChange={ignore} value={undefined} />,
    );
    expect(screen.getByText("No devices found")).toBeInTheDocument();
  });

  it("starts with none picked, and says which the user picks", async () => {
    const onValueChange = mock();
    render(
      <DevicePicker
        devices={DEVICES}
        onValueChange={onValueChange}
        value={undefined}
      />,
    );
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    await userEvent.click(screen.getByRole("radio", { name: "Nano X" }));
    expect(onValueChange).toHaveBeenCalledWith(2);
  });

  it("marks the one picked", () => {
    render(<DevicePicker devices={DEVICES} onValueChange={ignore} value={1} />);
    expect(screen.getByRole("radio", { name: "Keyboard" })).toBeChecked();
  });
});
