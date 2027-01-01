import { describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ColorPickerButton } from "./ColorPickerButton";

/** The button, the colors picked with it, and the keys the page hears. */
const button = () => {
  const picked: string[] = [];
  const heard: string[] = [];
  document.addEventListener("keydown", ({ key }) => {
    heard.push(key);
  });
  render(
    <ColorPickerButton
      label="Custom color"
      onPick={(color) => {
        picked.push(color);
      }}
      picked={false}
      value="#ef4444"
    />,
  );
  return { heard, picked };
};

const pickerButton = () => screen.getByRole("button", { name: "Custom color" });

describe(ColorPickerButton, () => {
  it("starts from the color in use and picks any other", async () => {
    const { picked } = button();
    await userEvent.click(pickerButton());
    const hex = screen.getByLabelText("Hex");
    expect(hex).toHaveValue("#ef4444");
    await userEvent.clear(hex);
    await userEvent.type(hex, "1971C2{Enter}");

    expect(picked).toStrictEqual(["#1971c2"]);
    expect(pickerButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("closes at Escape, which the page does not hear", async () => {
    const { heard, picked } = button();
    await userEvent.click(pickerButton());
    await userEvent.keyboard("{Escape}");

    expect(pickerButton()).toHaveAttribute("aria-expanded", "false");
    expect(picked).toStrictEqual([]);
    expect(heard).toStrictEqual([]);
  });
});
