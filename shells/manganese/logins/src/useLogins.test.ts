import { afterEach, describe, expect, it } from "bun:test";
import type { Option } from "@cprussin/option-result";
import { None, Ok, Some } from "@cprussin/option-result";
import type { ShellWindow as Window } from "@domicile-desktop/manganese-window-management/window";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import type { ExtensionCommands } from "@domicile-desktop/sdk/extension";
import { FakeDesktop, fakeWindow } from "@domicile-desktop/sdk/fake-desktop";
import type { FilledLogin, LoginForm } from "@domicile-desktop/sdk/login-form";
import {
  fakeDesktop,
  installedApp,
} from "@domicile-desktop/system-apps/fake-desktop";
import { act, renderHook, waitFor } from "@testing-library/react";

import type { LoginsDesktop } from "./useLogins";
import { AskStage, useLogins } from "./useLogins";

const GEARY = {
  ...ShellWindow.App("7", "Inbox"),
  desktopId: "org.gnome.Geary",
};
const OTHER = { ...ShellWindow.App("8", "Files"), desktopId: "files" };
const PAGE = ShellWindow.Browser(
  "4",
  "https://example.com/",
  "Example",
  undefined,
  false,
  false,
);

/** An extension with the one command `name`. */
const manager = (name: string): ExtensionCommands => ({
  commands: [{ description: "", global: false, keys: undefined, name }],
  id: "manager",
  name: "Manager",
  profile: "Default",
});

/** A desk whose active window is `active`, showing `form`. */
const desk = ({
  active,
  commands = [],
  form = Some({ password: "p", username: "u" }),
  read = () => Promise.resolve(),
}: {
  active: Window | undefined;
  commands?: readonly ExtensionCommands[];
  form?: Option<LoginForm>;
  /** Settles once app `id`'s form has been looked for. */
  read?: (id: string) => Promise<void>;
}) => {
  const filled: FilledLogin[] = [];
  const fake = new FakeDesktop();
  fake.set({ extensions: { commands } });
  fake.answer("windows.fillLogin", (_, login) => {
    filled.push(login);
    return Ok("set" as const);
  });
  fake.answer("windows.loginForm", async (id) => {
    await read(id);
    return Ok(form);
  });
  const { domicile } = fake;
  const { apps, dbus } = fakeDesktop({}, undefined, undefined, {
    installed: [installedApp("org.gnome.Geary.desktop", "Geary")],
  });
  const said: (string | undefined)[] = [];
  const desktop: LoginsDesktop = { ...domicile, apps, dbus };
  const { rerender, result } = renderHook(
    (props: { active: Window | undefined; locked: boolean }) =>
      useLogins(desktop, props),
    { initialProps: { active, locked: false } },
  );
  result.current.notices[" subscribe"](({ options }) => {
    said.push(String(options.title));
  });
  return {
    fake,
    filled,
    press: async () => {
      await act(async () => {
        result.current.toggle();
        await settled();
      });
    },
    ran: () => fake.calls.filter(([name]) => name === "extensions.runCommand"),
    rerender,
    result,
    said,
  };
};

/** Lets what was started settle. */
const settled = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

afterEach(() => {
  document.body.replaceChildren();
});

describe(useLogins, () => {
  it("asks unseen first with a manager that counts its matches", async () => {
    const { press, result } = desk({
      active: GEARY,
      commands: [manager("autofill_login")],
    });

    await press();

    expect(result.current.asking).toMatchObject({
      app: { name: "Geary" },
      stage: AskStage.Quiet,
    });

    act(() => {
      result.current.leaveToUser();
    });

    expect(result.current.asking?.stage).toBe(AskStage.Panel);
  });

  it("names a sandboxed app by the id its sandbox gives it", async () => {
    const { fake, press, result } = desk({ active: GEARY });
    fake.set({
      windows: {
        list: [
          fakeWindow("7", {
            sandboxAppId: "com.example.Game",
            sandboxed: true,
          }),
        ],
      },
    });

    await press();

    expect(result.current.asking).toMatchObject({
      app: { name: "Game" },
      login: { url: "https://com-example-game.domicile-app/" },
    });
  });

  it("asks in the panel at once with any other, or none it knows", async () => {
    const { press, result } = desk({
      active: GEARY,
      commands: [manager("fill_username_password")],
    });

    await press();

    expect(result.current.asking?.stage).toBe(AskStage.Panel);
  });

  it("fills the app and says so", async () => {
    const { filled, press, result, said } = desk({ active: GEARY });
    await press();

    act(() => {
      result.current.fill({ password: "pw", username: "alex" });
    });

    expect(result.current.asking).toBeUndefined();
    await waitFor(() => {
      expect(said).toEqual(["Login filled in"]);
    });
    expect(filled).toEqual([
      {
        password: { field: "p", value: "pw" },
        username: { field: "u", value: "alex" },
      },
    ]);
  });

  it("says when the window shows no login form", async () => {
    const { press, result, said } = desk({ active: GEARY, form: None() });

    await press();

    expect(result.current.asking).toBeUndefined();
    expect(said).toEqual(["No login fields here"]);
  });

  it("is called off by a second press", async () => {
    const { press, result } = desk({ active: GEARY });
    await press();
    await press();

    expect(result.current.asking).toBeUndefined();
  });

  it("is called off by a second press while the form is looked for", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const { press, result, said } = desk({
      active: GEARY,
      read: () => promise,
    });
    await press();
    await press();
    await act(async () => {
      resolve();
      await settled();
    });

    expect(result.current.asking).toBeUndefined();
    expect(said).toEqual([]);
  });

  it("stays on the window asked for last when an older one's form is found late", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const { press, rerender, result } = desk({
      active: GEARY,
      read: (id) => (id === "7" ? promise : Promise.resolve()),
    });
    await press();
    rerender({ active: OTHER, locked: false });
    await press();
    const asked = result.current.asking;
    expect(asked?.window).toBe(OTHER.id);

    await act(async () => {
      resolve();
      await settled();
    });

    expect(result.current.asking).toBe(asked);
  });

  it("is called off when another window takes the keyboard, or the desktop locks", async () => {
    const { press, rerender, result } = desk({ active: GEARY });
    await press();
    rerender({ active: OTHER, locked: false });
    expect(result.current.asking).toBeUndefined();

    await press();
    rerender({ active: OTHER, locked: true });
    expect(result.current.asking).toBeUndefined();
  });

  it("runs the manager's own command on a browser window's page", async () => {
    const { press, ran, result } = desk({
      active: PAGE,
      commands: [manager("autofill_login")],
    });

    await press();

    expect(ran()).toEqual([
      ["extensions.runCommand", "manager", "autofill_login"],
    ]);
    expect(result.current.asking).toBeUndefined();
  });

  it("says when a browser window has no manager to ask", async () => {
    const { press, said } = desk({ active: PAGE });

    await press();

    expect(said).toEqual(["No password manager"]);
  });

  it("does nothing with no window", async () => {
    const { press, result, said } = desk({ active: undefined });

    await press();

    expect(result.current.asking).toBeUndefined();
    expect(said).toEqual([]);
  });
});
