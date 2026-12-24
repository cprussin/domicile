// `<webview>` in an Electron page. The page's half, webview-preload.cjs, asks
// for each element's page here, over the page's IPC; it opens as a view of the
// element's window, placed where the element is. See "<webview>" in
// docs/architecture/ELECTRON-APPS.md.

import type { EventEmitter } from "node:events";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";
import type { Rectangle } from "./browser-window.ts";

/** The IPC channel the page's half calls on, which no app names. */
export const WEBVIEW_CHANNEL = "$domicile:webview";

/** The page's half, ahead of the app's preload. */
export const WEBVIEW_PRELOAD = join(import.meta.dirname, "webview-preload.cjs");

/** What the page's half finds in its process.argv: which page it is in. */
export const WEBVIEW_TAG = "--domicile-webview-tag";
export const WEBVIEW_GUEST = "--domicile-webview-guest";

/** An element's attributes, by which its page opens: Electron's `params`. */
const Params = z.object({
  allowpopups: z.boolean(),
  disableblinkfeatures: z.string(),
  disablewebsecurity: z.boolean(),
  enableblinkfeatures: z.string(),
  httpreferrer: z.string(),
  nodeintegration: z.boolean(),
  nodeintegrationinsubframes: z.boolean(),
  partition: z.string(),
  plugins: z.boolean(),
  preload: z.string(),
  src: z.string(),
  useragent: z.string(),
  webpreferences: z.string(),
});
type Params = z.infer<typeof Params>;

const Place = z
  .object({
    height: z.number(),
    width: z.number(),
    x: z.number(),
    y: z.number(),
  })
  .nullable();

const Call = z.union([
  z.tuple([z.literal("start")]),
  z.tuple([z.literal("attach"), Params]),
  z.tuple([z.literal("detach"), z.number()]),
  z.tuple([z.literal("load"), z.number(), z.string()]),
  z.tuple([z.literal("place"), z.number(), Place]),
  z.tuple([z.literal("call"), z.number(), z.string(), z.array(z.unknown())]),
  z.tuple([z.literal("to-host"), z.string(), z.array(z.unknown())]),
]);

/** The webContents methods an element has. */
export const WEBVIEW_METHODS: ReadonlySet<string> = new Set([
  "adjustSelection",
  "canGoBack",
  "canGoForward",
  "canGoToOffset",
  "centerSelection",
  "clearHistory",
  "closeDevTools",
  "copy",
  "cut",
  "delete",
  "downloadURL",
  "executeJavaScript",
  "findInPage",
  "focus",
  "getTitle",
  "getURL",
  "getUserAgent",
  "getZoomFactor",
  "getZoomLevel",
  "goBack",
  "goForward",
  "goToIndex",
  "goToOffset",
  "insertCSS",
  "insertText",
  "inspectElement",
  "inspectServiceWorker",
  "inspectSharedWorker",
  "isAudioMuted",
  "isCrashed",
  "isCurrentlyAudible",
  "isDevToolsFocused",
  "isDevToolsOpened",
  "isLoading",
  "isLoadingMainFrame",
  "isWaitingForResponse",
  "loadURL",
  "openDevTools",
  "paste",
  "pasteAndMatchStyle",
  "print",
  "printToPDF",
  "redo",
  "reload",
  "reloadIgnoringCache",
  "removeInsertedCSS",
  "replace",
  "replaceMisspelling",
  "scrollToBottom",
  "scrollToTop",
  "selectAll",
  "send",
  "sendInputEvent",
  "setAudioMuted",
  "setUserAgent",
  "setVisualZoomLevelLimits",
  "setZoomFactor",
  "setZoomLevel",
  "stop",
  "stopFindInPage",
  "undo",
  "unselect",
]);

/** The ones an element's caller waits on. */
const WAITED = new Set([
  "executeJavaScript",
  "insertCSS",
  "insertText",
  "loadURL",
  "print",
  "printToPDF",
  "removeInsertedCSS",
]);

/** The attributes that do nothing on this engine. */
const UNUSED = [
  "disableblinkfeatures",
  "enableblinkfeatures",
  "httpreferrer",
  "nodeintegrationinsubframes",
  "plugins",
] as const;

/** The page's events its element emits, with the event object's arguments. */
const EVENTS = [
  "console-message",
  "context-menu",
  "did-change-theme-color",
  "did-fail-load",
  "did-finish-load",
  "did-frame-finish-load",
  "did-frame-navigate",
  "did-navigate",
  "did-navigate-in-page",
  "did-redirect-navigation",
  "did-start-loading",
  "did-start-navigation",
  "did-stop-loading",
  "dom-ready",
  "enter-html-full-screen",
  "found-in-page",
  "leave-html-full-screen",
  "media-paused",
  "media-started-playing",
  "page-favicon-updated",
  "page-title-updated",
  "render-process-gone",
  "update-target-url",
  "will-navigate",
] as const;

/** The webPreferences a <webview>'s page may open with. */
export type GuestPreferences = {
  additionalArguments?: readonly string[] | undefined;
  contextIsolation?: boolean | undefined;
  /** False for no scripts, which the engine can't do. */
  javascript?: boolean | undefined;
  nodeIntegration?: boolean | undefined;
  partition?: string | undefined;
  preload?: string | undefined;
  sandbox?: boolean | undefined;
  webSecurity?: boolean | undefined;
};

/** A page as a <webview> uses it, its holder's or its own. */
type Contents = EventEmitter & {
  readonly id: number;
  readonly close: () => void;
  readonly getZoomFactor: () => number;
  readonly isDestroyed: () => boolean;
  readonly loadURL: (
    url: string,
    options?: {
      readonly httpReferrer?: string;
      readonly userAgent?: string;
    },
  ) => Promise<void>;
  readonly send: (channel: string, ...args: unknown[]) => void;
  readonly setUserAgent: (userAgent: string) => void;
};

/** A <webview>'s page, and the view that shows it. */
type Guest<Page extends Contents> = {
  readonly contents: Page;
  /** Puts it at `place` in its holder's page, or hides it. */
  readonly place: (place: Rectangle | undefined) => void;
};

type Answer = Promise<Result<{ readonly result: unknown }, string>>;

/**
 * An app's `<webview>`s. `open` makes the page of one in `embedder`, or throws
 * why the engine can't; `warn` says once what an attribute doesn't do here.
 */
export const createWebviews = <Page extends Contents>(
  open: (embedder: Page, preferences: GuestPreferences) => Guest<Page>,
  eventObject: () => { readonly defaultPrevented: boolean },
  warn: (attribute: string, why: string) => void,
) => {
  /** Each open page of a <webview>'s, by the id of the page it is in. */
  const guests = new Map<number, Map<number, Guest<Page>>>();
  /** The page each <webview>'s page is in, by its id. */
  const embedders = new Map<number, Page>();
  /** The pages whose elements have no allowpopups. */
  const popupless = new WeakSet<Page>();

  const attach = (
    embedder: Page,
    runsWith: GuestPreferences,
    params: Params,
  ) => {
    const preferences = preferencesOf(runsWith, params);
    for (const attribute of UNUSED) {
      if (params[attribute] !== "" && params[attribute] !== false) {
        warn(attribute, `a <webview>'s ${attribute} does nothing here`);
      }
    }
    const event = eventObject();
    // The app may change either, or refuse the page.
    embedder.emit("will-attach-webview", event, preferences, params);
    if (event.defaultPrevented) {
      return null;
    }
    if (preferences.javascript === false) {
      throw new Error(
        "a <webview> without javascript would run its page's scripts here, so it doesn't open",
      );
    }
    const guest = open(embedder, {
      ...preferences,
      additionalArguments: [
        ...(preferences.additionalArguments ?? []),
        WEBVIEW_GUEST,
      ],
    });
    const { contents } = guest;
    const { id } = contents;
    const held = guests.get(embedder.id) ?? new Map<number, Guest<Page>>();
    guests.set(embedder.id, held);
    held.set(id, guest);
    embedders.set(id, embedder);
    for (const name of EVENTS) {
      contents.on(name, (_event: unknown, ...args: unknown[]) => {
        tell(id, name, name === "context-menu" ? args.map(frameless) : args);
      });
    }
    contents.once("destroyed", () => {
      tell(id, "destroyed", []);
      embedders.delete(id);
      held.delete(id);
    });
    if (!params.allowpopups) {
      popupless.add(contents);
    }
    if (params.useragent !== "") {
      contents.setUserAgent(params.useragent);
    }
    embedder.emit("did-attach-webview", eventObject(), contents);
    return [id, params.src];
  };

  /** Has page `id`'s element emit `name`. */
  const tell = (id: number, name: string, args: readonly unknown[]) => {
    const embedder = embedders.get(id);
    // A window's <webview>s close after it does.
    if (embedder !== undefined && !embedder.isDestroyed()) {
      embedder.send(WEBVIEW_CHANNEL, id, name, args);
    }
  };

  const run = async (
    page: Page,
    runsWith: GuestPreferences,
    call: z.infer<typeof Call>,
  ): Promise<unknown> => {
    const guestOf = (id: number) => {
      const guest = guests.get(page.id)?.get(id);
      if (guest === undefined) {
        throw new Error("this <webview>'s page is gone");
      }
      return guest;
    };
    switch (call[0]) {
      case "start": {
        // A new document, so the last one's are gone.
        clear(page);
        return undefined;
      }
      case "attach": {
        return attach(page, runsWith, call[1]);
      }
      case "detach": {
        guests.get(page.id)?.get(call[1])?.contents.close();
        return undefined;
      }
      case "load": {
        // A load that fails is did-fail-load's to say.
        guestOf(call[1])
          .contents.loadURL(call[2])
          .catch(() => undefined);
        return undefined;
      }
      case "place": {
        const zoom = page.getZoomFactor();
        const [, id, place] = call;
        guests
          .get(page.id)
          ?.get(id)
          ?.place(
            place === null
              ? undefined
              : {
                  height: Math.round(place.height * zoom),
                  width: Math.round(place.width * zoom),
                  x: Math.round(place.x * zoom),
                  y: Math.round(place.y * zoom),
                },
          );
        return undefined;
      }
      case "call": {
        const [, id, method, args] = call;
        const { contents } = guestOf(id);
        const own: unknown = WEBVIEW_METHODS.has(method)
          ? Reflect.get(contents, method)
          : undefined;
        if (typeof own === "function") {
          const answer: unknown = Reflect.apply(own, contents, args);
          if (WAITED.has(method)) {
            return await answer;
          } else {
            // Electron's element answers these at once, with no promise: a
            // reload's failure is did-fail-load's to say.
            Promise.resolve(answer).catch(() => undefined);
            return answer instanceof Promise ? undefined : answer;
          }
        } else {
          throw new Error(`a <webview> has no ${method}`);
        }
      }
      case "to-host": {
        tell(page.id, "ipc-message", [call[1], call[2]]);
        return undefined;
      }
    }
  };

  /** Closes the pages of `page`'s <webview>s: its document is gone. */
  const clear = (page: Page) => {
    for (const { contents } of [...(guests.get(page.id)?.values() ?? [])]) {
      contents.close();
    }
    guests.delete(page.id);
  };

  return {
    /**
     * The answer to `page`'s call, or undefined when `channel` is the app's.
     * `runsWith` are its webPreferences: only a page with `webviewTag` has
     * <webview>s, and only one's own page tells the page it is in anything.
     */
    answer: (
      page: Page,
      runsWith: GuestPreferences & {
        readonly webviewTag?: boolean | undefined;
      },
      channel: string,
      args: readonly unknown[],
    ): Answer | undefined => {
      if (channel !== WEBVIEW_CHANNEL) {
        return undefined;
      }
      const asked = Call.safeParse(args);
      if (!asked.success) {
        return Promise.resolve(Err("a <webview>'s call isn't one"));
      } else if (asked.data[0] !== "to-host" && runsWith.webviewTag !== true) {
        return Promise.resolve(Err("this window has no webviewTag"));
      } else {
        return run(page, runsWith, asked.data).then(
          (result) => Ok({ result }),
          (error: unknown) =>
            Err(error instanceof Error ? error.message : String(error)),
        );
      }
    },
    clear,
    /** Whether `page` may open windows, before the app is asked. */
    mayOpenWindows: (page: Page) => !popupless.has(page),
  };
};

/** A context menu's params as the element's event carries them: no page's frame. */
const frameless = (params: unknown) =>
  typeof params === "object" && params !== null
    ? { ...params, frame: null }
    : params;

/**
 * The webPreferences of a <webview> with attributes `params` in a page that
 * runs with `embedder`: what the page itself is held to, its <webview>s are.
 */
const preferencesOf = (
  embedder: GuestPreferences,
  params: Params,
): GuestPreferences => {
  const asked = new Map(
    params.webpreferences
      .split(",")
      .map((each) => each.split("=").map((part) => part.trim()))
      .filter(([name]) => name !== "")
      .map(([name = "", value]) => [name.toLowerCase(), isOn(value)]),
  );
  const nodeIntegration =
    embedder.nodeIntegration === true && params.nodeintegration;
  return {
    contextIsolation:
      embedder.contextIsolation !== false ||
      asked.get("contextisolation") !== false,
    ...(asked.get("javascript") === false ? { javascript: false } : {}),
    nodeIntegration,
    sandbox:
      embedder.sandbox !== false || (asked.get("sandbox") ?? !nodeIntegration),
    webSecurity: !params.disablewebsecurity,
    ...(params.partition === "" ? {} : { partition: params.partition }),
    ...(params.preload === "" ? {} : { preload: preloadPath(params.preload) }),
  };
};

/** A webpreferences attribute's value: on unless it says otherwise. */
const isOn = (value: string | undefined) =>
  value === undefined || ["1", "true", "yes"].includes(value.toLowerCase());

/** The file a preload attribute names, which Electron takes by file: alone. */
const preloadPath = (url: string) => {
  const { href, protocol } = new URL(url);
  if (protocol === "file:") {
    return fileURLToPath(href);
  } else {
    throw new Error('Only "file:" protocol is supported in "preload"');
  }
};
