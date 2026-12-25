import { describe, expect, it } from "bun:test";

import type { Settings } from "./config-schema";
import { readSettings } from "./config-schema";
import { keyboardChange, onLayout, onSystemKeyboard } from "./keyboard";

const GERMAN = {
  xkb_layout: "de",
  xkb_model: "pc105",
  xkb_options: ["compose:ralt"],
  xkb_variant: "nodeadkeys",
};

/** The keyboard the desktop types on with `keyboard` in its config. */
const typedOn = (keyboard: Record<string, unknown>): Xkb =>
  onSystemKeyboard({ input: { keyboard } }, settings(keyboard), GERMAN).input
    .keyboard;

type Xkb = Settings["input"]["keyboard"];

const settings = (keyboard: Record<string, unknown>): Settings =>
  readSettings({ input: { keyboard } }).match({
    Err: (why) => {
      throw new Error(why);
    },
    Ok: (read) => read,
  });

describe(onSystemKeyboard, () => {
  it("types on the computer's where the config sets no layout", () => {
    expect(typedOn({})).toMatchObject(GERMAN);
  });

  it("replaces only the options where the config sets only those", () => {
    expect(typedOn({ xkb_options: ["caps:escape"] })).toMatchObject({
      ...GERMAN,
      xkb_options: ["caps:escape"],
    });
  });

  it.each([
    [{ xkb_layout: "us" }],
    [{ xkb_variant: "dvp" }],
    [{ xkb_model: "pc104" }],
    [{ xkb_rules: "evdev" }],
    [{ keymaps: [{ name: "us" }] }],
  ])("leaves %p as the config has it", (keyboard) => {
    expect(typedOn(keyboard)).toEqual(settings(keyboard).input.keyboard);
  });
});

describe(keyboardChange, () => {
  const change = (keyboard: Record<string, unknown>, next: Partial<Xkb>) =>
    keyboardChange(
      { input: { keyboard } },
      { ...typedOn(keyboard), ...next },
      GERMAN,
    );

  /** The change on a computer with no layout set. */
  const plainChange = (keyboard: Record<string, unknown>, next: Partial<Xkb>) =>
    keyboardChange(
      { input: { keyboard } },
      { ...settings(keyboard).input.keyboard, ...next },
      undefined,
    );

  it("writes one field where that is all that changes", () => {
    expect(plainChange({}, { xkb_layout: "fr" })).toEqual({
      path: ["input", "keyboard", "xkb_layout"],
      value: "fr",
    });
  });

  it("removes a field set back to its default", () => {
    expect(plainChange({ xkb_layout: "fr" }, { xkb_layout: "us" })).toEqual({
      path: ["input", "keyboard", "xkb_layout"],
      value: undefined,
    });
  });

  it("writes the computer's layout beside a new variant, which means nothing without it", () => {
    expect(change({}, { xkb_variant: "neo" })).toEqual({
      path: ["input", "keyboard"],
      value: {
        xkb_layout: "de",
        xkb_model: "pc105",
        xkb_options: ["compose:ralt"],
        xkb_variant: "neo",
      },
    });
  });

  it("writes us where the computer's layout is another", () => {
    expect(
      change({ repeat: { rate: 40 } }, { xkb_layout: "us", xkb_variant: "" }),
    ).toEqual({
      path: ["input", "keyboard"],
      value: {
        repeat: { rate: 40 },
        xkb_layout: "us",
        xkb_model: "pc105",
        xkb_options: ["compose:ralt"],
      },
    });
  });

  it("goes back to the computer's layout when set to the same", () => {
    expect(
      change(
        { xkb_layout: "us", xkb_options: ["compose:ralt"] },
        { ...GERMAN },
      ),
    ).toEqual({ path: ["input", "keyboard"], value: {} });
  });

  it("writes no options where the computer has some", () => {
    expect(change({}, { xkb_options: [] })).toEqual({
      path: ["input", "keyboard", "xkb_options"],
      value: [],
    });
  });
});

describe(onLayout, () => {
  const { keyboard } = settings({
    xkb_layout: "us,ru",
    xkb_variant: "dvp,phonetic",
  }).input;

  it.each([
    ["de", ""],
    ["us", "dvp"],
    ["us,ru,de", "dvp,phonetic"],
    ["us,de", "dvp"],
    ["de,ru", ",phonetic"],
  ])("on %s keeps the variants of the layouts that stay", (layout, variant) => {
    expect(onLayout(keyboard, layout)).toEqual({
      ...keyboard,
      xkb_layout: layout,
      xkb_variant: variant,
    });
  });
});
