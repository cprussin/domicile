import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";

import { AppReuse } from "./desktop/browser";
import { DownloadState } from "./desktop/downloads";
import type { Shortcut } from "./desktop/keyboard";
import {
  FakeDesktop,
  fakeBrowserWindow,
  fakeListening,
  fakeWindow,
} from "./fake-desktop";
import type { SystemError } from "./system";
import { SystemErrorKind } from "./system";

const PROFILE = {
  color: "#808080",
  configSites: [],
  enabledExtensions: [],
  extensions: [],
  isDefault: false,
  isDefaultPrivate: false,
  isPrivate: false,
  lockedExtensions: [],
  name: "",
  pinnedSites: [],
};

/** What has settled of `promise` once everything already due has run. */
const settledNow = async <T>(promise: Promise<T>): Promise<T | "waiting"> => {
  let outcome: T | "waiting" = "waiting";
  void promise.then((value) => {
    outcome = value;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return outcome;
};

describe("FakeDesktop", () => {
  it("starts as a desktop the compositor has said nothing of", () => {
    const { domicile } = new FakeDesktop();

    expect(domicile.windows.list).toStrictEqual([]);
    expect(domicile.windows.focused).toBeUndefined();
    expect(domicile.browser.windows).toBeUndefined();
    expect(domicile.session.locked).toBeUndefined();
    expect(domicile.pictureInPicture.videos).toStrictEqual([]);
    expect(domicile.appearance.highContrast).toBe(false);
  });

  it("sets what a shell reads, and says each thing changed once", () => {
    const fake = new FakeDesktop();
    const heard: string[] = [];
    fake.domicile.windows.on("focuschange", () => {
      heard.push(`focus ${fake.domicile.windows.focused}`);
    });
    fake.domicile.keyboard.on("modifierschange", () => {
      heard.push("modifiers");
    });
    fake.domicile.appearance.on("change", () => {
      heard.push("appearance");
    });

    fake.set({
      appearance: { highContrast: true, reducedMotion: true },
      windows: { focused: "term" },
    });

    expect(fake.domicile.appearance.reducedMotion).toBe(true);
    expect(heard).toStrictEqual(["appearance", "focus term"]);
  });

  it("sets every subject before saying any changed", () => {
    const fake = new FakeDesktop();
    let locked: boolean | undefined;
    fake.domicile.windows.on("focuschange", () => {
      locked = fake.domicile.session.locked;
    });

    fake.set({ session: { locked: true }, windows: { focused: "term" } });

    expect(locked).toBe(true);
  });

  it("stops telling a listener that unsubscribed", () => {
    const fake = new FakeDesktop();
    let heard = 0;
    const listener = () => {
      heard += 1;
    };
    const stop = fake.domicile.windows.on("change", listener);
    fake.domicile.windows.on("change", listener);

    fake.appear("term");
    stop();
    fake.appear("files");

    expect(heard).toBe(3);
  });

  it("says a moment to those listening for it", () => {
    const fake = new FakeDesktop();
    const asked: string[] = [];
    let replaced = 0;
    fake.domicile.windows.on("focusrequest", (appId) => {
      asked.push(appId);
    });
    fake.domicile.on("compositorreplaced", () => {
      replaced += 1;
    });

    fake.emit("windows.focusrequest", "term");
    fake.emit("compositorreplaced");

    expect(asked).toStrictEqual(["term"]);
    expect(replaced).toBe(1);
  });

  it("refuses an event the desktop doesn't have, as the desktop does", () => {
    const { domicile } = new FakeDesktop();

    expect(() =>
      // @ts-expect-error a plain JavaScript shell has no compiler to say so
      domicile.windows.on("changed", () => undefined),
    ).toThrow(
      new TypeError(
        "no event changed here; there is change, focuschange, focusrequest",
      ),
    );
    expect(() =>
      // @ts-expect-error as above
      domicile.on("windows.change", () => undefined),
    ).toThrow("no event windows.change here; there is compositorreplaced");
  });

  it("presses a chord, with its modifiers held", () => {
    const fake = new FakeDesktop();
    const pressed: Shortcut[] = [];
    fake.domicile.keyboard.on("shortcut", (shortcut) => {
      pressed.push(shortcut);
    });

    fake.press("Meta+Shift+q", 16);

    expect(pressed).toStrictEqual([
      {
        altKey: false,
        chord: "Meta+Shift+q",
        ctrlKey: false,
        keycode: 16,
        metaKey: true,
        shiftKey: true,
      },
    ]);
  });

  it("records each call by its name on the desktop", () => {
    const fake = new FakeDesktop();

    fake.domicile.windows.focus("term");
    fake.domicile.processes.launch(["kitty"]);
    void fake.domicile.apps.installed();

    expect(fake.calls).toStrictEqual([
      ["windows.focus", "term"],
      ["processes.launch", ["kitty"]],
      ["apps.installed"],
    ]);
  });

  it("records a call without the options it left out", () => {
    const fake = new FakeDesktop();

    fake.domicile.processes.launch(["kitty"], undefined);

    expect(fake.calls).toStrictEqual([["processes.launch", ["kitty"]]]);
  });

  it("answers a call as the test says, with its arguments", async () => {
    const fake = new FakeDesktop();
    fake.answer("files.readText", (path) =>
      path === "/etc/hostname"
        ? Ok("desk\n")
        : Err({ kind: SystemErrorKind.NotFound, message: path }),
    );

    expect(await fake.domicile.files.readText("/etc/hostname")).toStrictEqual(
      Ok("desk\n"),
    );
    expect(await fake.domicile.files.readText("/etc/none")).toStrictEqual(
      Err({ kind: SystemErrorKind.NotFound, message: "/etc/none" }),
    );
  });

  it("leaves a call waiting until the test answers it", async () => {
    const fake = new FakeDesktop();
    const asked = fake.domicile.apps.terminal();

    expect(await settledNow(asked)).toBe("waiting");
    fake.answer("apps.terminal", () =>
      Err({ kind: SystemErrorKind.NotFound, message: "none" }),
    );

    expect(await asked).toStrictEqual(
      Err({ kind: SystemErrorKind.NotFound, message: "none" }),
    );
  });

  it("answers a call that waited once", async () => {
    const fake = new FakeDesktop();
    let answered = 0;
    const asked = fake.domicile.displays.sleep();
    const answer = () => {
      answered += 1;
      return Ok<"set", SystemError>("set");
    };

    fake.answer("displays.sleep", answer);
    fake.answer("displays.sleep", answer);
    await asked;

    expect(answered).toBe(1);
  });

  it("rejects a call whose answer throws, as the desktop's do", async () => {
    const fake = new FakeDesktop();
    fake.answer("extensions.uninstall", () => {
      throw new Error("the config's own");
    });

    await expect(fake.domicile.extensions.uninstall("a")).rejects.toThrow(
      "the config's own",
    );
  });

  it("does what the test says for a call that answers nothing", () => {
    const fake = new FakeDesktop();
    fake.appear("term");
    fake.answer("windows.close", (appId) => {
      fake.close(appId);
    });

    fake.domicile.windows.close("term");

    expect(fake.domicile.windows.list).toStrictEqual([]);
  });

  it("lists a window that appeared, changed and closed", () => {
    const fake = new FakeDesktop();

    fake.appear("term", { title: "Terminal" });
    fake.change("term", { height: 480, width: 640 });
    fake.appear("menu", { parent: "term" });
    fake.close("menu");

    expect(fake.domicile.windows.list).toStrictEqual([
      fakeWindow("term", { height: 480, title: "Terminal", width: 640 }),
    ]);
  });

  it("refuses to change a window that isn't open", () => {
    const fake = new FakeDesktop();

    expect(() => {
      fake.change("term", { title: "Terminal" });
    }).toThrow('no window "term" is open');
    expect(() => {
      fake.close("term");
    }).toThrow('no window "term" is open');
    expect(() => {
      fake.changeBrowser("7", { title: "Example" });
    }).toThrow('no browser window "7" is open');
    expect(() => {
      fake.closeBrowser("7");
    }).toThrow('no browser window "7" is open');
  });

  it("opens and closes browser windows as the engine does", () => {
    const fake = new FakeDesktop();

    fake.domicile.browser.open("https://example.com/");
    fake.openBrowser("https://example.org/", { opener: "1" });
    fake.domicile.browser.openPrivate("https://example.net/");
    fake.changeBrowser("2", { title: "Example" });
    fake.domicile.browser.close("1");

    expect(fake.domicile.browser.windows).toStrictEqual([
      fakeBrowserWindow("2", "https://example.org/", {
        opener: "1",
        profile: "default",
        title: "Example",
      }),
      fakeBrowserWindow("3", "https://example.net/", {
        isPrivate: true,
        profile: "private",
      }),
    ]);
  });

  it("closes a window a shell names that isn't open, as the engine does", () => {
    const fake = new FakeDesktop();

    fake.domicile.browser.close("7");

    expect(fake.calls).toStrictEqual([["browser.close", "7"]]);
  });

  it("lists an Electron app's view apart from the windows", () => {
    const fake = new FakeDesktop();

    fake.openBrowser("app://editor/", { isApp: true });
    fake.openBrowser("app://editor/view", { isApp: true, parent: "1" });
    fake.changeBrowser("2", { x: 8 });

    expect(fake.domicile.browser.windows).toMatchObject([
      { id: "1", profile: undefined },
    ]);
    expect(fake.domicile.browser.views).toMatchObject([{ id: "2", x: 8 }]);
  });

  it("opens a window in the profile the desk opens one in", () => {
    const fake = new FakeDesktop();
    fake.set({
      browser: {
        profiles: [
          { ...PROFILE, id: "home", isDefault: true },
          { ...PROFILE, id: "guest", isDefaultPrivate: true, isPrivate: true },
          { ...PROFILE, id: "work" },
        ],
      },
    });

    fake.domicile.browser.open("https://example.com/");
    fake.domicile.browser.openPrivate("https://example.com/");
    fake.domicile.browser.open("https://example.com/", { profile: "work" });
    fake.domicile.browser.openApp("https://example.com/");
    fake.domicile.browser.reopen("1", "work");

    expect(
      fake.domicile.browser.windows?.map(({ profile }) => profile),
    ).toStrictEqual(["work", "guest", "work", "home"]);
  });

  it("takes an unset profile or partition as one left out, as the desktop does", () => {
    const fake = new FakeDesktop();
    const { browser } = fake.domicile;

    // @ts-expect-error a plain JavaScript shell may pass on what it has not set
    browser.open("https://example.com/", {
      partition: undefined,
      profile: undefined,
    });
    browser.open("https://example.com/", { profile: "" });
    browser.openApp("https://example.com/", { profile: "" });

    expect(
      browser.windows?.map(({ partition, profile }) => [partition, profile]),
    ).toStrictEqual([
      ["", "default"],
      ["", "default"],
      ["", "default"],
    ]);
  });

  it("ends a browser window's share when the shell stops it", () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com/", {
      isCaptured: true,
      isShared: true,
    });

    fake.domicile.browser.stopSharing("1");

    expect(fake.domicile.browser.windows).toMatchObject([
      { isCaptured: false, isShared: false },
    ]);
  });

  it("reuses an app window with the same id, as the engine does", () => {
    const fake = new FakeDesktop();
    const { browser } = fake.domicile;

    browser.openApp("https://mail.example/", { id: "mail" });
    browser.openApp("https://chat.example/", {
      id: "chat",
      reuse: AppReuse.Focus,
    });
    browser.openApp("https://mail.example/a", {
      id: "mail",
      reuse: AppReuse.Focus,
    });
    browser.openApp("https://mail.example/b", {
      id: "mail",
      reuse: AppReuse.Navigate,
    });
    browser.openApp("https://mail.example/c", { id: "mail" });

    expect(
      browser.windows?.map(({ appId, id, url }) => [id, appId, url]),
    ).toStrictEqual([
      ["1", "mail", "https://mail.example/b"],
      ["2", "chat", "https://chat.example/"],
      ["3", "mail", "https://mail.example/c"],
    ]);
  });

  it("restores a closed browser window once", async () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com/", { partition: "guest" });
    fake.closeBrowser("1");

    expect(await fake.domicile.browser.restoreClosed("1")).toBe("2");
    expect(await fake.domicile.browser.restoreClosed("1")).toBeUndefined();
    expect(fake.domicile.browser.windows).toMatchObject([
      { id: "2", partition: "guest", url: "https://example.com/" },
    ]);
  });

  it("keeps nothing of a closed private window to restore", async () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com/", { isPrivate: true });
    fake.closeBrowser("1");

    expect(await fake.domicile.browser.restoreClosed("1")).toBeUndefined();
  });

  it("pins a site to a profile, and says which site routes an address", async () => {
    const fake = new FakeDesktop();
    fake.set({
      browser: {
        profiles: [
          { ...PROFILE, id: "home", isDefault: true },
          { ...PROFILE, configSites: ["*.example.com"], id: "work" },
          { ...PROFILE, id: "play" },
        ],
      },
    });
    const { browser } = fake.domicile;

    await browser.pin("games.example.com", "play");

    expect(browser.profiles?.[2]?.pinnedSites).toStrictEqual([
      "games.example.com",
    ]);
    expect(await browser.siteFor("https://games.example.com/a")).toBe(
      "games.example.com",
    );
    expect(await browser.siteFor("https://example.com/")).toBe("*.example.com");
    expect(await browser.siteFor("https://example.org/")).toBeUndefined();
    await expect(browser.pin("*.example.com", "play")).rejects.toThrow(
      "only the config changes that",
    );
  });

  it("switches a profile's extension", async () => {
    const fake = new FakeDesktop();
    fake.set({
      browser: {
        profiles: [{ ...PROFILE, extensions: ["vault"], id: "work" }],
      },
    });
    const { browser } = fake.domicile;

    await browser.setExtensionEnabled("work", "vault", true);
    expect(browser.profiles?.[0]?.enabledExtensions).toStrictEqual(["vault"]);
    await browser.setExtensionEnabled("work", "vault", false);
    expect(browser.profiles?.[0]?.enabledExtensions).toStrictEqual([]);
    await expect(
      browser.setExtensionEnabled("work", "notes", true),
    ).rejects.toThrow("no extension notes is installed");
  });

  it("clears every download not in progress, as the engine does", () => {
    const fake = new FakeDesktop();
    const download = (id: string, state: DownloadState) => ({
      canRetry: false,
      id,
      offTheRecord: false,
      page: "https://example.com/",
      path: `/tmp/${id}`,
      receivedBytes: 0,
      state,
      totalBytes: 1,
      window: "",
    });
    fake.set({
      downloads: {
        list: [
          download("done", DownloadState.Complete),
          download("going", DownloadState.InProgress),
        ],
      },
    });

    fake.domicile.downloads.clear();

    expect(fake.domicile.downloads.list?.map(({ id }) => id)).toStrictEqual([
      "going",
    ]);
  });

  it("hands back a tray menu's watch, and records what the shell asks of it", () => {
    const fake = new FakeDesktop();
    const address = { bus: ":1.7", path: "/Menu" };
    const onMenu = () => {
      throw new Error("no menu was sent");
    };

    const menu = fake.domicile.tray.menu(address, onMenu);
    menu.stop();

    expect(fake.calls).toStrictEqual([["tray.menu", address, onMenu]]);
  });
});

describe("fakeListening", () => {
  const ERROR = { kind: SystemErrorKind.Other, message: "gone" };

  /** What the shell gets from listening, as `fake` answers it. */
  const listened = async (fake: FakeDesktop) =>
    (await fake.domicile.session.idleAfter(60)).match({
      Err: () => {
        throw new Error("refused");
      },
      Ok: (listening) => listening,
    });

  /** Every item, until the end. */
  const heard = async <T>(items: ReadableStream<T>) => {
    const all: T[] = [];
    for await (const item of items) {
      all.push(item);
    }
    return all;
  };

  const listeningDesktop = () => {
    const fake = new FakeDesktop();
    const idle = fakeListening<boolean>();
    fake.answer("session.idleAfter", idle.answer);
    return { fake, idle };
  };

  it("says each item until the shell stops listening", async () => {
    const { fake, idle } = listeningDesktop();
    const listening = await listened(fake);

    idle.say(true);
    idle.say(false);
    expect(idle.stopped).toBe(false);
    listening.stop();

    expect(await heard(listening.items)).toStrictEqual([true, false]);
    expect(await listening.ended).toStrictEqual(Ok("stopped"));
    expect(idle.stopped).toBe(true);
  });

  it("keeps what is said before the shell listens", async () => {
    const { fake, idle } = listeningDesktop();
    idle.say(true);

    const listening = await listened(fake);
    listening.stop();

    expect(await heard(listening.items)).toStrictEqual([true]);
  });

  it("is heard by every call that listens, each stopping alone", async () => {
    const { fake, idle } = listeningDesktop();
    const first = await listened(fake);
    const second = await listened(fake);

    idle.say(true);
    first.stop();
    expect(idle.stopped).toBe(false);
    idle.say(false);
    second.stop();

    expect(await heard(first.items)).toStrictEqual([true]);
    expect(await heard(second.items)).toStrictEqual([true, false]);
    expect(idle.stopped).toBe(true);
  });

  it("ends with the error that broke it", async () => {
    const { fake, idle } = listeningDesktop();
    const listening = await listened(fake);

    idle.fail(ERROR);

    expect(await listening.ended).toStrictEqual(Err(ERROR));
  });

  it("refuses to break when nothing listens", () => {
    expect(() => {
      fakeListening<boolean>().fail(ERROR);
    }).toThrow("not listening");
  });
});
