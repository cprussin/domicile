import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import type { WebContents } from "./browser-window.ts";
import { setUp } from "./browser-window-fixture.ts";
import {
  WEBVIEW_CHANNEL,
  WEBVIEW_GUEST,
  WEBVIEW_METHODS,
  WEBVIEW_PRELOAD,
  WEBVIEW_TAG,
} from "./webviews.ts";
import { fromWire } from "./wire-values.ts";

const ATTRIBUTES = {
  allowpopups: false,
  disableblinkfeatures: "",
  disablewebsecurity: false,
  enableblinkfeatures: "",
  httpreferrer: "",
  nodeintegration: false,
  nodeintegrationinsubframes: false,
  partition: "",
  plugins: false,
  preload: "",
  src: "https://chat.test/",
  useragent: "",
  webpreferences: "",
};

/** A window whose page may have <webview>s, open at a page. */
const setUpPage = (webPreferences: object = { webviewTag: true }) => {
  const made = setUp();
  const window = new made.BrowserWindow({ webPreferences });
  window.loadURL("https://app.test/").catch(() => undefined);
  let nextInvoke = 1;
  /** The answer to page `from`'s half calling the host. */
  const call = async (from: number, ...args: unknown[]) => {
    const invoke = nextInvoke++;
    made.say({
      args,
      channel: WEBVIEW_CHANNEL,
      frame: { process: 1, routing: 1 },
      invoke,
      type: "ipc_invoke",
      window: from,
    } as never);
    await new Promise((resolve) => setImmediate(resolve));
    const reply = made.sent.find(
      (each) => each.type === "ipc_reply" && each.invoke === invoke,
    );
    if (reply?.type !== "ipc_reply") {
      throw new Error("no answer");
    } else if ("error" in reply) {
      throw new Error(reply.error);
    } else {
      return fromWire(reply.result);
    }
  };
  /** What page `to`'s half was told, as [page, event, arguments]. */
  const told = (to: number) =>
    made.sent.flatMap((each) =>
      each.type === "ipc_send" &&
      each.window === to &&
      each.channel === WEBVIEW_CHANNEL
        ? [each.args.map((arg) => fromWire(arg))]
        : [],
    );
  return { ...made, call, told, window };
};

describe("webviews", () => {
  it("opens an element's page as a view of its window, where the element is", async () => {
    const { app, call, sent, told, window } = setUpPage();
    const made: [string, WebContents | null][] = [];
    app.on("web-contents-created", (_event, contents: WebContents) => {
      made.push([contents.getType(), contents.hostWebContents]);
    });
    const attached: WebContents[] = [];
    window.webContents.on("did-attach-webview", (_event, contents) => {
      attached.push(contents as WebContents);
    });

    const answer = await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/");
    await call(1, "place", 2, { height: 300, width: 400, x: 60, y: 10 });

    expect(answer).toEqual([2, "https://chat.test/"]);
    expect(made).toEqual([["webview", window.webContents]]);
    expect(attached.map((contents) => contents.id)).toEqual([2]);
    expect(sent).toContainEqual(
      expect.objectContaining({
        arguments: [WEBVIEW_GUEST],
        type: "open_window",
        url: "https://chat.test/",
        view: true,
        window: 2,
      }),
    );
    const place = { height: 300, width: 400, window: 2, x: 60, y: 10 };
    expect(sent.at(-2)).toMatchObject({ views: [place], window: 1 });

    await call(1, "place", 2, null);
    expect(sent.findLast((each) => each.type === "set_views")).toMatchObject({
      views: [{ ...place, hidden: true }],
    });

    attached[0]?.emit("did-navigate", {}, "https://chat.test/a", 200, "OK");
    await call(2, "to-host", "unread", [3]);
    expect(told(1).slice(-2)).toEqual([
      [2, "did-navigate", ["https://chat.test/a", 200, "OK"]],
      [2, "ipc-message", ["unread", [3]]],
    ]);

    await call(1, "detach", 2);
    expect(sent.at(-2)).toEqual({ type: "destroy_window", window: 2 });
  });

  it("lets the app change an element's page, or refuse it", async () => {
    const { call, sent, window } = setUpPage();
    window.webContents.once("will-attach-webview", (_event, preferences) => {
      (preferences as { partition: string }).partition = "persist:mine";
    });
    await call(1, "attach", { ...ATTRIBUTES, partition: "persist:theirs" });
    await call(1, "load", 2, "https://chat.test/");
    expect(sent).toContainEqual(
      expect.objectContaining({
        session: "persist:mine",
        type: "open_window",
        window: 2,
      }),
    );

    window.webContents.once("will-attach-webview", (event) => {
      event.preventDefault();
    });
    expect(await call(1, "attach", ATTRIBUTES)).toBeNull();
  });

  it("holds an element's page to what its own page is held to", async () => {
    const asked: unknown[] = [];
    const { call, window } = setUpPage();
    window.webContents.on("will-attach-webview", (_event, preferences) =>
      asked.push(preferences),
    );
    await call(1, "attach", {
      ...ATTRIBUTES,
      nodeintegration: true,
      preload: "file:///app/pre%20load.js",
      webpreferences: "contextIsolation=no, sandbox=no",
    });
    expect(asked).toEqual([
      {
        contextIsolation: true,
        nodeIntegration: false,
        preload: "/app/pre load.js",
        sandbox: true,
        webSecurity: true,
      },
    ]);
    await expect(
      call(1, "attach", { ...ATTRIBUTES, preload: "https://a.test/x.js" }),
    ).rejects.toThrow("file:");
  });

  it("answers only for a page's own <webview>s, in a window with webviewTag", async () => {
    const plain = setUpPage({});
    await expect(plain.call(1, "attach", ATTRIBUTES)).rejects.toThrow(
      "webviewTag",
    );

    const { BrowserWindow, call } = setUpPage();
    const other = new BrowserWindow({ webPreferences: { webviewTag: true } });
    other.loadURL("https://b.test/").catch(() => undefined);
    await call(1, "attach", ATTRIBUTES);
    await expect(call(2, "call", 3, "getURL", [])).rejects.toThrow("gone");
    await expect(call(1, "call", 3, "close", [])).rejects.toThrow("no close");
    expect(await call(1, "call", 3, "getZoomFactor", [])).toBe(1);
  });

  it("closes a page's <webview>s as it starts a new document", async () => {
    const { call, window } = setUpPage();
    await call(1, "attach", ATTRIBUTES);
    expect(window.contentView.children).toHaveLength(1);

    await call(1, "start");
    expect(window.contentView.children).toHaveLength(0);
  });

  it("opens no window for an element without allowpopups", async () => {
    const { call, window } = setUpPage();
    const attached: WebContents[] = [];
    window.webContents.on("did-attach-webview", (_event, contents) => {
      attached.push(contents as WebContents);
    });
    await call(1, "attach", ATTRIBUTES);
    await call(1, "attach", { ...ATTRIBUTES, allowpopups: true });
    // Whatever the app's handler says.
    attached[0]?.setWindowOpenHandler(() => ({ action: "allow" }));
    expect(
      attached.map((contents) => contents.windowOpenAnswer({} as never).action),
    ).toEqual(["deny", "allow"]);
  });

  it("tells the element of a context menu, but no page's frame", async () => {
    const { call, told, window } = setUpPage();
    let contents: WebContents | undefined;
    window.webContents.on("did-attach-webview", (_event, made) => {
      contents = made as WebContents;
    });
    await call(1, "attach", ATTRIBUTES);
    contents?.emit("context-menu", {}, { frame: contents.mainFrame, x: 3 });
    expect(told(1).at(-1)).toEqual([
      2,
      "context-menu",
      [{ frame: null, x: 3 }],
    ]);
  });

  it("closes a window ahead of its <webview>'s page", async () => {
    const { call, say, window } = setUpPage();
    let isTold = false;
    window.webContents.on("did-attach-webview", (_event, contents) => {
      (contents as WebContents).once("destroyed", () => {
        isTold = true;
      });
    });
    await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/");
    say({ type: "window_closed", window: 1 });
    say({ type: "window_closed", window: 2 });
    expect(isTold).toBe(true);
  });

  it("refuses an element the engine can't run, and not the app", async () => {
    const { call, window } = setUpPage();
    window.webContents.once("will-attach-webview", (_event, preferences) => {
      (preferences as { offscreen: boolean }).offscreen = true;
    });
    await expect(call(1, "attach", ATTRIBUTES)).rejects.toThrow("offscreen");
  });

  it("opens an element's page without scripts when it asks", async () => {
    const { call, sent } = setUpPage();
    await call(1, "attach", {
      ...ATTRIBUTES,
      webpreferences: "javascript=no",
    });
    await call(1, "load", 2, "https://chat.test/");
    expect(sent).toContainEqual(
      expect.objectContaining({
        javascript: false,
        type: "open_window",
        window: 2,
      }),
    );
  });

  it("runs the page's half ahead of the app's preload", () => {
    const { sent } = setUpPage({ preload: "/app/own.js", webviewTag: true });
    const [open] = sent;
    if (open?.type !== "open_window") {
      throw new Error("no window opened");
    }
    expect(open.arguments).toEqual([WEBVIEW_TAG]);
    const { preload } = open;
    expect(preload?.indexOf(WEBVIEW_PRELOAD)).toBeGreaterThan(0);
    expect(preload?.indexOf("/app/own.js")).toBeGreaterThan(
      preload?.indexOf(WEBVIEW_PRELOAD) ?? Number.POSITIVE_INFINITY,
    );
  });

  it("has every method the page's half gives an element", () => {
    const half = readFileSync(WEBVIEW_PRELOAD, "utf8");
    const lists = half.slice(
      half.indexOf("const METHODS = {"),
      half.indexOf("const install ="),
    );
    const named = [...lists.matchAll(/^ {6}"(\w+)",$/gmu)].map(
      ([, name]) => name,
    );
    // The page's half answers this one itself.
    expect(named.filter((name) => name !== "getWebContentsId").sort()).toEqual(
      [...WEBVIEW_METHODS].sort(),
    );
  });
});
