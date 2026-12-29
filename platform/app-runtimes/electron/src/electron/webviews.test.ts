import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import type { WireFrame } from "../engine.ts";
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
  blinkfeatures: "",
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

/** A load the element's attributes say nothing of. */
const PLAIN = { httpReferrer: "", userAgent: "" };

/** A window whose page may have <webview>s, open at a page. */
const setUpPage = (webPreferences: object = { webviewTag: true }) => {
  const made = setUp();
  const window = new made.BrowserWindow({ webPreferences });
  window.loadURL("https://app.test/").catch(() => undefined);
  let nextInvoke = 1;
  /** The answer to page `from`'s half calling the host. */
  const call = (from: number, ...args: unknown[]) =>
    callIn(undefined, from, ...args);
  /** As `call`, from `frame` of the page, or its main frame for none. */
  const callIn = async (
    frame: WireFrame | undefined,
    from: number,
    ...args: unknown[]
  ) => {
    const invoke = nextInvoke++;
    made.say({
      args,
      channel: WEBVIEW_CHANNEL,
      invoke,
      type: "ipc_invoke",
      window: from,
      ...(frame && { frame }),
    });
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
  return { ...made, call, callIn, told, window };
};

describe("webviews", () => {
  it("opens an element's page for the element's own page alone", async () => {
    const { app, call, sent, told, window } = setUpPage();
    const made: [string, number | undefined][] = [];
    app.on("web-contents-created", (_event, contents: WebContents) => {
      made.push([contents.getType(), contents.hostWebContents?.id]);
    });
    const attached: WebContents[] = [];
    window.webContents.on("did-attach-webview", (_event, contents) => {
      attached.push(contents as WebContents);
    });

    const answer = await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/", PLAIN);

    expect(answer).toEqual([2, "https://chat.test/"]);
    expect(made).toEqual([["webview", 1]]);
    expect(attached.map((contents) => contents.id)).toEqual([2]);
    expect(sent).toContainEqual(
      expect.objectContaining({
        arguments: [WEBVIEW_GUEST],
        embedder: 1,
        type: "open_window",
        url: "https://chat.test/",
        view: true,
        window: 2,
      }),
    );
    // The window has no view of it: its element is where it shows.
    expect(sent.filter((each) => each.type === "set_views")).toEqual([]);
    expect(window.contentView.children).toEqual([]);

    attached[0]?.emit("did-navigate", {}, "https://chat.test/a", 200, "OK");
    await call(2, "to-host", "unread", [3]);
    expect(told(1).slice(-2)).toEqual([
      [2, "did-navigate", ["https://chat.test/a", 200, "OK"]],
      [2, "ipc-message", ["unread", [3], [0, 0]]],
    ]);

    await call(1, "detach", 2);
    expect(sent.at(-2)).toEqual({ type: "destroy_window", window: 2 });
  });

  it("names the frame that sent to its element, which sends back to it", async () => {
    const { call, callIn, sent, told } = setUpPage();
    const frame = { process: 4, routing: 8 };
    await call(1, "attach", {
      ...ATTRIBUTES,
      nodeintegrationinsubframes: true,
    });
    await call(1, "load", 2, "https://chat.test/", PLAIN);

    await callIn(frame, 2, "to-host", "unread", [3]);
    expect(told(1).at(-1)).toEqual([2, "ipc-message", ["unread", [3], [4, 8]]]);
    await call(1, "call", 2, "sendToFrame", [[4, 8], "read", 3]);
    expect(sent).toContainEqual({
      args: [3],
      channel: "read",
      frame,
      type: "ipc_send",
      window: 2,
    });
  });

  it("lets the app change an element's page, or refuse it", async () => {
    const { call, sent, window } = setUpPage();
    window.webContents.once("will-attach-webview", (_event, preferences) => {
      Object.assign(preferences as object, {
        partition: "persist:mine",
        webviewTag: true,
      });
    });
    await call(1, "attach", { ...ATTRIBUTES, partition: "persist:theirs" });
    await call(1, "load", 2, "https://chat.test/", PLAIN);
    expect(sent).toContainEqual(
      expect.objectContaining({
        // No <webview>s of its own, whatever the app says.
        arguments: [WEBVIEW_GUEST],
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
        nodeIntegrationInSubFrames: false,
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

  it("answers no frame of the page's about <webview>s", async () => {
    const { callIn } = setUpPage();
    await expect(
      callIn({ process: 4, routing: 8 }, 1, "attach", ATTRIBUTES),
    ).rejects.toThrow("no webviewTag");
  });

  it("closes a page's <webview>s as it starts a new document", async () => {
    const { call } = setUpPage();
    await call(1, "attach", ATTRIBUTES);
    expect(await call(1, "call", 2, "getZoomFactor", [])).toBe(1);

    await call(1, "start");
    await expect(call(1, "call", 2, "getZoomFactor", [])).rejects.toThrow(
      "gone",
    );
  });

  it.each([
    ["its page leaves for one without the preload", { type: "page_gone" }],
    [
      "its page's renderer crashes",
      {
        entries: [],
        focused: false,
        frame_token: "f",
        gone: { exit_code: 11, reason: "crashed" },
        index: 0,
        loading: false,
        pid: 0,
        process_id: 4,
        routing_id: 1,
        type: "page_state",
        waiting: false,
      },
    ],
  ] as const)("closes a page's <webview>s as %s", async (_when, event) => {
    const { call, say, sent } = setUpPage();
    await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/", PLAIN);
    sent.length = 0;

    say({ ...event, window: 1 } as never);

    expect(sent).toEqual([{ type: "destroy_window", window: 2 }]);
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
    await call(1, "load", 2, "https://chat.test/", PLAIN);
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

  it("opens an element's page with the scripts, features and headers it asks for", async () => {
    const { call, sent } = setUpPage();
    await call(1, "attach", {
      ...ATTRIBUTES,
      blinkfeatures: "CSSFoo",
      disableblinkfeatures: "ExecCommand",
      enableblinkfeatures: "PreciseMemoryInfo, CSSBar",
      nodeintegrationinsubframes: true,
      webpreferences: "javascript=no",
    });
    await call(1, "load", 2, "https://chat.test/", {
      httpReferrer: "https://from.test/",
      userAgent: "Mine/1",
    });
    expect(sent).toContainEqual(
      expect.objectContaining({
        blink_features: ["CSSFoo", "PreciseMemoryInfo", "CSSBar"],
        disabled_blink_features: ["ExecCommand"],
        javascript: false,
        load: { referrer: { policy: "default", url: "https://from.test/" } },
        preload_in_frames: true,
        type: "open_window",
        user_agent: "Mine/1",
        window: 2,
      }),
    );
  });

  it("gives an element's page the keyboard as part of its window", async () => {
    const { BrowserWindow, call, say, window } = setUpPage();
    const attached: WebContents[] = [];
    window.webContents.on("did-attach-webview", (_event, contents) => {
      attached.push(contents as WebContents);
    });
    await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/", PLAIN);
    const [contents] = attached;
    if (contents === undefined) {
      throw new Error("nothing attached");
    }
    expect(BrowserWindow.fromWebContents(contents as never)?.id).toBe(1);

    say({
      entries: [],
      focused: true,
      frame_token: "f",
      index: 0,
      loading: false,
      pid: 1,
      process_id: 4,
      routing_id: 1,
      type: "page_state",
      waiting: false,
      window: 2,
    });
    expect(window.isFocused()).toBe(true);
  });

  it("has the page an element is in focus it as the app focuses its page", async () => {
    const { call, sent, told, window } = setUpPage();
    let contents: WebContents | undefined;
    window.webContents.on("did-attach-webview", (_event, made) => {
      contents = made as WebContents;
    });
    await call(1, "attach", ATTRIBUTES);
    await call(1, "load", 2, "https://chat.test/", PLAIN);
    sent.length = 0;

    contents?.focus();

    // The window alone would give the keyboard to what had it in its page.
    expect(told(1)).toEqual([[2, "focus", []]]);
    expect(sent).toContainEqual(
      expect.objectContaining({ type: "focus_window", window: 2 }),
    );
  });

  it("answers a picture of an element's page", async () => {
    const { call, window } = setUpPage();
    await call(1, "attach", ATTRIBUTES);
    // Hidden, it draws nothing to take.
    window.hide();
    expect(await call(1, "call", 2, "capturePage", [])).toEqual({
      height: 0,
      png: Buffer.alloc(0),
      width: 0,
    });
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
      half.indexOf("const ASYNC_METHODS = ["),
      half.indexOf("const imageOf ="),
    );
    const named = [...lists.matchAll(/^ {6}"(\w+)",$/gmu)].map(
      ([, name]) => name,
    );
    // The element's class has these itself.
    expect([...named, "capturePage", "focus"].sort()).toEqual(
      [...WEBVIEW_METHODS].sort(),
    );
  });
});
