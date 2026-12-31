import { describe, expect, it } from "bun:test";
import { FakeDomicileHost } from "../fake-host";
import { CastSource, CastSourceKind } from "../portal";
import { AppReuse } from "./browser";
import { desktop } from "./desktop";

describe("browser", () => {
  it("lists nothing until the browser has", () => {
    expect(
      desktop(new FakeDomicileHost().host).browser.windows,
    ).toBeUndefined();
  });

  it("lists each browser window with undefined for no popup window", () => {
    const fake = new FakeDomicileHost();
    fake.openBrowser("https://example.com/");

    expect(desktop(fake.host).browser.windows).toStrictEqual([
      {
        agent: undefined,
        appId: "",
        extensionWindow: undefined,
        height: 0,
        id: "1",
        ignoresPointer: false,
        isApp: false,
        isCaptured: false,
        isDiscarded: false,
        isHidden: false,
        isPrivate: false,
        isShared: false,
        isShareSwitchable: false,
        menu: undefined,
        menuBarAutoHide: false,
        menuBarVisible: true,
        messageBox: undefined,
        opener: undefined,
        parent: undefined,
        partition: "",
        pid: undefined,
        popupMenu: undefined,
        popupWindow: undefined,
        profile: "default",
        shape: undefined,
        title: "",
        toplevelId: undefined,
        urgent: false,
        url: "https://example.com/",
        wantsFullscreen: false,
        wantsMaximized: false,
        wantsMinimized: false,
        width: 0,
        x: 0,
        y: 0,
      },
    ]);
  });

  it("lists the window whose page opened each one", () => {
    const fake = new FakeDomicileHost();
    fake.openBrowser("https://a.example/");
    fake.openBrowser("https://b.example/", { opener: "1" });

    expect(
      desktop(fake.host).browser.windows?.map((window) => window.opener),
    ).toStrictEqual([undefined, "1"]);
  });

  it("lists the agent seat that opened each one", () => {
    const fake = new FakeDomicileHost();
    fake.openBrowser("https://a.example/");
    fake.openBrowser("https://b.example/", { agent: "agent-3" });

    expect(
      desktop(fake.host).browser.windows?.map((window) => window.agent),
    ).toStrictEqual([undefined, "agent-3"]);
  });

  it("lists an Electron app's views apart from the windows", () => {
    const fake = new FakeDomicileHost();
    fake.openBrowser("https://a.example/", { isApp: true });
    fake.openBrowser("https://b.example/", {
      height: 560,
      parent: "1",
      width: 800,
      x: 0,
      y: 40,
    });
    const { browser } = desktop(fake.host);

    expect(browser.windows?.map(({ id }) => id)).toEqual(["1"]);
    expect(
      browser.views?.map(({ id, parent, x, y, width, height }) => ({
        height,
        id,
        parent,
        width,
        x,
        y,
      })),
    ).toEqual([{ height: 560, id: "2", parent: "1", width: 800, x: 0, y: 40 }]);
    // The same lists until the browser lists again, as a React store needs.
    expect(browser.windows).toBe(browser.windows);
    expect(browser.views).toBe(browser.views);
  });

  it("lists no views until the browser has", () => {
    expect(desktop(new FakeDomicileHost().host).browser.views).toBeUndefined();
  });

  it("opens and closes browser windows", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.open("https://a.example/");
    browser.open("https://b.example/", { partition: "persist:work" });
    browser.openPrivate("https://c.example/");
    browser.openApp("https://d.example/");
    browser.close("1");
    browser.clickMenu("2", 7);
    browser.answerMessageBox("2", 1, true, 3);
    browser.answerPopupMenu("2", 3);
    browser.setWindowState("2", {
      fullscreen: true,
      maximized: false,
      minimized: false,
    });

    expect(fake.calls).toStrictEqual([
      ["openBrowserWindow", "https://a.example/", "", ""],
      ["openBrowserWindow", "https://b.example/", "persist:work", ""],
      ["openPrivateBrowserWindow", "https://c.example/"],
      ["openAppWindow", "https://d.example/", "", "new", ""],
      ["closeBrowserWindow", "1"],
      ["clickBrowserWindowMenu", "2", 7],
      ["answerBrowserWindowMessageBox", "2", 1, true, 3],
      ["answerBrowserWindowPopupMenu", "2", 3],
      ["setBrowserWindowState", "2", false, false, true],
    ]);
  });

  it("unloads a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host).browser.discard("1");

    expect(fake.calls).toStrictEqual([["discardBrowserWindow", "1"]]);
  });

  it("ends the shares of a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host).browser.stopSharing("1");

    expect(fake.calls).toStrictEqual([["stopSharingBrowserWindow", "1"]]);
  });

  it("moves the shares of a window's page to another window", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host).browser.switchSharing(
      "1",
      CastSource.BrowserWindow({ id: "2", title: "News" }),
    );

    expect(fake.calls).toStrictEqual([
      ["switchSharingBrowserWindow", "1", "2"],
    ]);
  });

  describe("moving the shares of a window's page to an app's window", () => {
    /** Pushes the engine's ask, as the compositor marks it, or an app's. */
    const ask = (fake: FakeDomicileHost, switches: boolean) => {
      fake.dispatch("portalrequests", {
        data: JSON.stringify({
          items: [
            {
              app_id: "com.domicile_desktop.Domicile",
              body: {
                browser_windows: true,
                multiple: false,
                region: false,
                sources: [],
                ...(switches ? { switches } : {}),
              },
              id: 6,
              kind: "screen_cast",
            },
          ],
          type: "portal_requests",
        }),
      });
    };

    it("answers the engine's ask with it, and shows no dialog", () => {
      const fake = new FakeDomicileHost();
      const { browser, portals } = desktop(fake.host);
      browser.switchSharing("1", { id: "app-2", kind: CastSourceKind.Window });
      ask(fake, true);

      expect(portals.requests).toStrictEqual([]);
      expect(fake.calls).toStrictEqual([
        ["switchSharingToAppWindow", "1"],
        [
          "answerPortalRequest",
          6,
          JSON.stringify({
            kind: "screen_cast",
            sources: [{ id: "app-2", type: "window" }],
          }),
        ],
      ]);
    });

    it("leaves an app's own ask to the user", () => {
      const fake = new FakeDomicileHost();
      const { browser, portals } = desktop(fake.host);
      browser.switchSharing("1", { id: "app-2", kind: CastSourceKind.Window });
      ask(fake, false);

      expect(portals.requests?.map(({ id }) => id)).toStrictEqual([6]);
      expect(fake.calls).toStrictEqual([["switchSharingToAppWindow", "1"]]);
    });

    it("answers nothing the user chose no window for", () => {
      const fake = new FakeDomicileHost();
      const { portals } = desktop(fake.host);
      ask(fake, true);

      expect(portals.requests).toStrictEqual([]);
      expect(fake.calls).toStrictEqual([]);
    });
  });

  it("reopens a closed window as a new one, in its profile", async () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.open("https://a.example/", { profile: "work" });
    browser.close("1");

    expect(await browser.restoreClosed("1")).toBe("2");
    expect(
      browser.windows?.map(({ id, profile, url }) => [id, profile, url]),
    ).toEqual([["2", "work", "https://a.example/"]]);
    // Once only, as the engine keeps it once.
    expect(await browser.restoreClosed("1")).toBeUndefined();
  });

  it("reopens no private window, which leaves nothing behind", async () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.openPrivate("https://a.example/");
    browser.close("1");

    expect(await browser.restoreClosed("1")).toBeUndefined();
  });

  it("opens a window in a profile and moves one to another", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.open("https://a.example/", { profile: "work" });
    browser.reopen("1", "personal");
    browser.profileFor("https://b.example/").catch(() => {
      /* never answered */
    });

    expect(fake.calls).toStrictEqual([
      ["openBrowserWindow", "https://a.example/", "", "work"],
      ["reopenBrowserWindow", "1", "personal"],
      ["browserProfileFor", "https://b.example/"],
    ]);
    expect(browser.windows?.map(({ profile }) => profile)).toEqual([
      "personal",
    ]);
  });

  it("lists the browser profiles and says when they change", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    let changes = 0;
    const stop = browser.on("profilesChange", () => {
      changes += 1;
    });
    expect(browser.profiles).toBeUndefined();
    const work = {
      color: "#3366ff",
      configSites: [],
      enabledExtensions: [],
      extensions: [],
      id: "work",
      isDefault: true,
      isDefaultPrivate: false,
      isPrivate: false,
      isShared: false,
      isShareSwitchable: false,
      lockedExtensions: [],
      name: "Work",
      pinnedSites: [],
    };
    fake.set({ browserProfiles: [work] });

    expect(browser.profiles).toStrictEqual([work]);
    expect(changes).toBe(1);
    stop();
  });

  it("says which pages may be unloaded while memory is short", () => {
    const fake = new FakeDomicileHost();
    const heard: (readonly string[])[] = [];
    const stop = desktop(fake.host).browser.on("memoryShort", (ids) => {
      heard.push(ids);
    });

    fake.dispatch("browsermemoryshort", { data: '["2","1"]' });
    stop();
    fake.dispatch("browsermemoryshort", { data: '["2"]' });

    expect(heard).toStrictEqual([["2", "1"]]);
  });

  it("pins a site to a profile and finds the site that routes an address", async () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    const profile = (
      id: string,
      isDefault: boolean,
      configSites: string[],
    ) => ({
      color: "#3366ff",
      configSites,
      enabledExtensions: [],
      extensions: [],
      id,
      isDefault,
      isDefaultPrivate: false,
      isPrivate: false,
      isShared: false,
      isShareSwitchable: false,
      lockedExtensions: [],
      name: id,
      pinnedSites: [],
    });
    fake.set({
      browserProfiles: [
        profile("personal", true, []),
        profile("work", false, ["*.acme.com"]),
      ],
    });

    await browser.pin("github.com/acme", "work");
    expect(await browser.siteFor("https://github.com/acme/repo")).toBe(
      "github.com/acme",
    );
    expect(await browser.siteFor("https://docs.acme.com/")).toBe("*.acme.com");
    expect(await browser.siteFor("https://github.com/")).toBeUndefined();
    // The default profile unpins it.
    await browser.pin("github.com/acme", "personal");
    expect(browser.profiles?.map(({ pinnedSites }) => pinnedSites)).toEqual([
      [],
      [],
    ]);
    // Only the config moves its own sites.
    await expect(browser.pin("*.acme.com", "personal")).rejects.toThrow(
      "only the config",
    );
    expect(fake.calls[0]).toStrictEqual([
      "pinBrowserSite",
      "github.com/acme",
      "work",
    ]);
  });

  it("switches an extension in a profile, but not one the config switches", async () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    const BITWARDEN = "nngceckbapebfimnlniiiahkandclblb";
    const ONE_PASSWORD = "aeblfdkhhhdcdjpifhhbdiojplfjncoa";
    fake.set({
      browserProfiles: [
        {
          color: "#3366ff",
          configSites: [],
          enabledExtensions: [ONE_PASSWORD],
          extensions: [BITWARDEN, ONE_PASSWORD],
          id: "work",
          isDefault: true,
          isDefaultPrivate: false,
          isPrivate: false,
          lockedExtensions: [ONE_PASSWORD],
          name: "Work",
          pinnedSites: [],
        },
      ],
    });

    await browser.setExtensionEnabled("work", BITWARDEN, true);
    expect(browser.profiles?.[0]?.enabledExtensions).toEqual([
      ONE_PASSWORD,
      BITWARDEN,
    ]);
    expect(fake.calls[0]).toStrictEqual([
      "setBrowserProfileExtensionEnabled",
      "work",
      BITWARDEN,
      true,
    ]);
  });

  it("switches one the config lists with a temporary change to its list", async () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    const BITWARDEN = "nngceckbapebfimnlniiiahkandclblb";
    const ONE_PASSWORD = "aeblfdkhhhdcdjpifhhbdiojplfjncoa";
    const UBLOCK = "ddkjiahejlhfcafbddmgiahcphecmpfh";
    fake.set({
      browserProfiles: [
        {
          color: "#3366ff",
          configSites: [],
          enabledExtensions: [ONE_PASSWORD, UBLOCK],
          extensions: [BITWARDEN, ONE_PASSWORD, UBLOCK],
          id: "work",
          isDefault: true,
          isDefaultPrivate: false,
          isPrivate: false,
          lockedExtensions: [BITWARDEN, ONE_PASSWORD, UBLOCK],
          name: "Work",
          pinnedSites: [],
        },
      ],
    });
    const path = ["browser", "profiles", "work", "extensions"];
    /** Answers the next request, as the compositor would. */
    const answer = (value: string[] | undefined, written: string[]) => {
      fake.dispatch("configoverrides", {
        data: JSON.stringify({
          overrides:
            value === undefined
              ? []
              : [
                  {
                    path,
                    value: JSON.stringify(value),
                    written: JSON.stringify(written),
                  },
                ],
          type: "config_overrides",
        }),
      });
    };
    const settle = () => new Promise((done) => setTimeout(done, 0));
    // The file lists an extension the desk doesn't have, which stays.
    const written = ["gone", ONE_PASSWORD, UBLOCK];
    const switched = browser.setExtensionEnabled("work", UBLOCK, false);
    await settle();
    answer(undefined, []);
    await settle();
    answer([ONE_PASSWORD], written);
    await settle();
    answer(["gone", ONE_PASSWORD], written);
    await switched;
    expect(
      fake.calls.map((call) =>
        call[0] === "changeConfig" ? JSON.parse(String(call[1])) : call,
      ),
    ).toStrictEqual([
      { type: "which_config_overrides" },
      {
        path,
        type: "set_config_override",
        value: JSON.stringify([ONE_PASSWORD]),
      },
      {
        path,
        type: "set_config_override",
        value: JSON.stringify(["gone", ONE_PASSWORD]),
      },
    ]);

    const changed = browser.changedExtensions("work");
    answer(["gone", ONE_PASSWORD], written);
    expect(await changed).toStrictEqual([UBLOCK]);

    // Back on, it is the file's list again, in the file's order.
    fake.calls.length = 0;
    const reset = browser.resetExtension("work", UBLOCK);
    await settle();
    answer(["gone", ONE_PASSWORD], written);
    await settle();
    answer(undefined, []);
    await reset;
    expect(JSON.parse(String(fake.calls[1]?.[1]))).toStrictEqual({
      path,
      type: "set_config_override",
      value: JSON.stringify(written),
    });
  });

  it("opens an app window in a profile", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.openApp("https://mail.example/", { profile: "work" });

    expect(fake.calls).toStrictEqual([
      ["openAppWindow", "https://mail.example/", "", "new", "work"],
    ]);
    expect(browser.windows?.map(({ profile }) => profile)).toEqual(["work"]);
  });

  it("opens an app window with an id, reusing the open one as asked", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.openApp("https://mail.example/", { id: "mail" });
    browser.openApp("https://mail.example/", {
      id: "mail",
      reuse: AppReuse.Focus,
    });
    browser.openApp("https://mail.example/t/1", {
      id: "mail",
      reuse: AppReuse.Navigate,
    });

    expect(fake.calls).toStrictEqual([
      ["openAppWindow", "https://mail.example/", "mail", "new", ""],
      ["openAppWindow", "https://mail.example/", "mail", "focus", ""],
      ["openAppWindow", "https://mail.example/t/1", "mail", "navigate", ""],
    ]);
  });

  it("reads the element at a point of a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.elementAt("1", 20, 30.5)
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["browserWindowElementAt", "1", 20, 30.5],
    ]);
  });

  it("answers undefined for a point with no element", async () => {
    const fake = new FakeDomicileHost();
    const host = Object.assign(Object.create(fake.host), {
      browserWindowElementAt: () => Promise.resolve(null),
    });

    expect(await desktop(host).browser.elementAt("1", 0, 0)).toBeUndefined();
  });

  it("counts matches in a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.countMatches("1", "p.unread")
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["countBrowserWindowMatches", "1", "p.unread"],
    ]);
  });

  it("asks for the next count of matches in a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.nextMatchCount("1", "p.unread", 2)
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["nextBrowserWindowMatchCount", "1", "p.unread", 2],
    ]);
  });

  it("clicks a match in a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.clickMatch("1", "tr [data-id='7']")
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["clickBrowserWindowMatch", "1", "tr [data-id='7']"],
    ]);
  });

  it("asks for the links and controls in a window's page", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.hintTargets("1")
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([["browserWindowHintTargets", "1"]]);
  });

  it("presses one in place", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.pressTarget("1", "7:42")
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["pressBrowserWindowTarget", "1", "7:42", false],
    ]);
  });

  it("presses one for a new window", () => {
    const fake = new FakeDomicileHost();
    desktop(fake.host)
      .browser.pressTarget("1", "42", { newWindow: true })
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      ["pressBrowserWindowTarget", "1", "42", true],
    ]);
  });

  it("fetches with the browser's cookies", () => {
    const fake = new FakeDomicileHost();
    const { browser } = desktop(fake.host);
    browser.fetch("https://mail.example/feed").catch(() => {
      /* never answered */
    });
    browser
      .fetch("https://mail.example/api", {
        body: "{}",
        headers: [{ name: "Content-Type", value: "application/json" }],
        method: "POST",
        profile: "work",
        sapisidHashOrigin: "https://mail.example",
      })
      .catch(() => {
        /* never answered */
      });

    expect(fake.calls).toStrictEqual([
      [
        "fetchWithCookies",
        "https://mail.example/feed",
        "GET",
        [],
        null,
        null,
        "",
      ],
      [
        "fetchWithCookies",
        "https://mail.example/api",
        "POST",
        [{ name: "Content-Type", value: "application/json" }],
        "{}",
        "https://mail.example",
        "work",
      ],
    ]);
  });

  it("says the windows changed", async () => {
    const fake = new FakeDomicileHost();
    const changed = new Promise((resolve) => {
      desktop(fake.host).browser.on("change", () => {
        resolve(undefined);
      });
    });
    fake.openBrowser("https://example.com/");

    expect(await changed).toBeUndefined();
  });
});
