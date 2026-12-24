import { describe, expect, it } from "bun:test";

import { ConfigKind, configState, whyReadOnly } from "./config-state";
import type { SettingsFiles } from "./host";

const json = (text: string, writable = true): SettingsFiles => ({
  config: { path: "/home/me/.config/domicile/domicile.json", text, writable },
  evaluated: undefined,
  options: undefined,
  shell: undefined,
  systemKeyboard: undefined,
});

describe(configState, () => {
  it("edits a JSON config that can be written", () => {
    const state = configState(json('{"theme":{"mode":"light"}}'));
    expect(state.kind).toBe(ConfigKind.Json);
    expect(state.settings?.theme.mode).toBe("light");
    expect(whyReadOnly(state)).toBeUndefined();
  });

  it("shows a read-only config and says why", () => {
    const state = configState(json("{}", false));
    expect(state.settings?.theme.mode).toBe("dark");
    expect(whyReadOnly(state)).toBe(
      "These settings come from your config file, which can't be changed here. Change them where the file is made, such as your home-manager config.",
    );
  });

  it("shows a module config's values, which only its code can change", () => {
    const state = configState({
      config: {
        path: "/home/me/.config/domicile/domicile.ts",
        text: "export const idle = { blank_after_seconds: 60 };",
        writable: true,
      },
      evaluated: '{"idle":{"blank_after_seconds":60}}',
      options: undefined,
      shell: undefined,
      systemKeyboard: undefined,
    });
    expect(state.kind).toBe(ConfigKind.Module);
    expect(state.settings?.idle.blank_after_seconds).toBe(60);
    expect(whyReadOnly(state)).toBe(
      "/home/me/.config/domicile/domicile.ts is code. Change these settings in it, under Advanced.",
    );
  });

  it("cannot show a module that did not evaluate", () => {
    const state = configState({
      config: {
        path: "/home/me/.config/domicile/domicile.tsx",
        text: "export const theme = {",
        writable: true,
      },
      evaluated: undefined,
      options: undefined,
      shell: undefined,
      systemKeyboard: undefined,
    });
    expect(state.kind).toBe(ConfigKind.Unreadable);
    expect(whyReadOnly(state)).toBe(
      "/home/me/.config/domicile/domicile.tsx can't be read: the desktop started without it, because of a mistake in it.",
    );
  });

  it("shows the defaults of a desktop with no config", () => {
    const state = configState({
      config: undefined,
      evaluated: undefined,
      options: undefined,
      shell: undefined,
      systemKeyboard: undefined,
    });
    expect(state.settings?.output.max_scale).toBe(2);
    expect(whyReadOnly(state)).toBe(
      "This desktop has no config file, so it runs the defaults. Start it with one to change them here.",
    );
  });

  it("types on the computer's keyboard where the config sets none", () => {
    const systemKeyboard = {
      xkb_layout: "de",
      xkb_model: "",
      xkb_options: [],
      xkb_variant: "",
    };
    expect(
      [
        json("{}"),
        { ...json("{}"), config: undefined },
        {
          ...json("{}"),
          config: { path: "/domicile.ts", text: "", writable: true },
          evaluated: "{}",
        },
      ].map(
        (files) =>
          configState({ ...files, systemKeyboard }).settings?.input.keyboard
            .xkb_layout,
      ),
    ).toEqual(["de", "de", "de"]);
  });

  it("says why a config cannot be read", () => {
    const state = configState(json('{"theme":'));
    expect(state.kind).toBe(ConfigKind.Unreadable);
    expect(state.settings).toBeUndefined();
    expect(whyReadOnly(state)).toStartWith(
      "/home/me/.config/domicile/domicile.json can't be read: ",
    );
  });
});
