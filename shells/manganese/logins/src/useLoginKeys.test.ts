import { describe, expect, it } from "bun:test";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { acceleratorOf } from "@domicile-desktop/sdk/app-menu";
import type { ExtensionCommands } from "@domicile-desktop/sdk/extension";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, renderHook } from "@testing-library/react";

import type { PasswordManager } from "./password-manager";
import { useLoginKeys } from "./useLoginKeys";
import type { Asking } from "./useLogins";
import { AskStage } from "./useLogins";

const APP = ShellWindow.App("7", "Inbox");
const browser = (isApp: boolean) =>
  ShellWindow.Browser(
    "4",
    "https://example.com/",
    "Example",
    undefined,
    false,
    isApp,
  );

const manager = (
  id: string,
  name: string,
  keys: string,
): ExtensionCommands => ({
  commands: [
    { description: "", global: false, keys: acceleratorOf(keys), name },
  ],
  id,
  name: id,
  profile: "Default",
});
const BITWARDEN = manager("bitwarden", "autofill_login", "Ctrl+Shift+L");
const KEEPASSXC = manager("keepassxc", "fill_username_password", "Alt+Shift+U");

const asked = (stage: AskStage): Asking => {
  const about = {
    app: { icon: undefined, name: "Inbox" },
    login: {
      fill: () => Promise.resolve(true),
      password: true,
      site: undefined,
      url: "https://inbox.domicile-app/",
      username: true,
    },
    window: "7",
  };
  return stage === AskStage.Panel
    ? { ...about, stage }
    : {
        ...about,
        manager: {
          chord: "Ctrl+Shift+l",
          command: "autofill_login",
          counts: true,
          id: "bitwarden",
        },
        stage,
      };
};

type Props = {
  active?: ShellWindow | undefined;
  asking?: Asking | undefined;
  behindPanel?: boolean;
};

const desk = (commands: readonly ExtensionCommands[], props: Props = {}) => {
  const fake = new FakeDesktop();
  fake.set({ extensions: { commands } });
  const pressed: (string | undefined)[] = [];
  const toggle = (by?: PasswordManager) => {
    pressed.push(by?.id);
  };
  const { rerender, unmount } = renderHook(
    ({ active = APP, asking, behindPanel = false }: Props) => {
      useLoginKeys(fake.domicile, { asking, toggle }, { active, behindPanel });
    },
    { initialProps: props },
  );
  return {
    fake,
    /** The chords grabbed and not given back. */
    held: () => {
      const held: string[] = [];
      for (const [name, chord] of fake.calls) {
        if (name === "keyboard.grab") {
          held.push(String(chord));
        } else if (name === "keyboard.ungrab") {
          held.splice(held.indexOf(String(chord)), 1);
        }
      }
      return held;
    },
    pressed,
    rerender,
    unmount,
  };
};

describe(useLoginKeys, () => {
  it("fills an app's login on each manager's own keys, from that manager", () => {
    const { fake, held, pressed, unmount } = desk([BITWARDEN, KEEPASSXC]);
    expect(held()).toEqual(["Ctrl+Shift+l", "Alt+Shift+u"]);

    fake.press("Alt+Shift+u");
    fake.press("Ctrl+Shift+l");
    fake.press("Meta+d");

    expect(pressed).toEqual(["keepassxc", "bitwarden"]);

    unmount();
    expect(held()).toEqual([]);
  });

  it("follows the keys the user gives the manager", () => {
    const { fake, held } = desk([BITWARDEN]);

    act(() => {
      fake.set({
        extensions: {
          commands: [manager("bitwarden", "autofill_login", "Ctrl+Shift+K")],
        },
      });
    });

    expect(held()).toEqual(["Ctrl+Shift+k"]);
  });

  it("gives keys two managers share to the first", () => {
    const { fake, held, pressed } = desk([
      BITWARDEN,
      manager("other", "fillBest", "Ctrl+Shift+L"),
    ]);

    fake.press("Ctrl+Shift+l");

    expect(held()).toEqual(["Ctrl+Shift+l"]);
    expect(pressed).toEqual(["bitwarden"]);
  });

  it("takes them in an Electron app, and leaves them to a browser window", () => {
    const { held, rerender } = desk([BITWARDEN], { active: browser(true) });
    expect(held()).toEqual(["Ctrl+Shift+l"]);

    rerender({ active: browser(false) });
    expect(held()).toEqual([]);
  });

  it("leaves them to the panel's form, but not while asking unseen", () => {
    const { held, rerender } = desk([BITWARDEN], {
      asking: asked(AskStage.Quiet),
      behindPanel: true,
    });
    expect(held()).toEqual(["Ctrl+Shift+l"]);

    rerender({ asking: asked(AskStage.Panel), behindPanel: true });
    expect(held()).toEqual([]);
  });

  it("takes none behind one of the shell's panels", () => {
    const { held } = desk([BITWARDEN], { behindPanel: true });

    expect(held()).toEqual([]);
  });

  it("goes on with the others when the layout can't type one", () => {
    const { fake, pressed, rerender } = desk([BITWARDEN, KEEPASSXC], {
      behindPanel: true,
    });
    fake.answer("keyboard.grab", (chord) => {
      if (chord === "Ctrl+Shift+l") {
        throw new DOMException("no key types l", "NotFoundError");
      }
    });

    rerender({});

    fake.press("Alt+Shift+u");
    fake.press("Ctrl+Shift+l");
    expect(pressed).toEqual(["keepassxc"]);
  });
});
