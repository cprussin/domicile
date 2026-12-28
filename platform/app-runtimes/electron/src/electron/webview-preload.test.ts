import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// The page's half, in a page whose preload shares its world, over stand-ins for
// the host and for the engine showing a page in a frame.

type Call = readonly [string, ...unknown[]];
/** What the test uses of a page: the DOM's types would change Node's, package-wide. */
type PageElement = EventTarget & {
  innerHTML: string;
  readonly append: (child: PageElement) => void;
  readonly getAttribute: (name: string) => string | null;
  readonly remove: () => void;
  readonly replaceChildren: () => void;
  readonly setAttribute: (name: string, value: string) => void;
  readonly shadowRoot: Page | null;
};
type Page = {
  readonly body: PageElement;
  readonly createElement: (name: string) => PageElement;
  readonly querySelector: (selector: string) => PageElement | null;
};
/** The element as an app uses it. */
type Webview = PageElement & {
  partition: string;
  src: string;
  readonly capturePage: () => Promise<{
    readonly getSize: () => unknown;
    readonly isEmpty: () => boolean;
    readonly toDataURL: () => string;
  }>;
  readonly getURL: () => string;
  readonly getWebContentsId: () => number;
  readonly insertCSS: (css: string) => Promise<unknown>;
};

const calls: Call[] = [];
let heard: (event: unknown, ...args: unknown[]) => void = () => undefined;
let nextId = 5;
/** What the host answers a call with. */
let answer: () => Promise<unknown> = () => Promise.resolve(7);
/** Each frame the engine was asked to show a page in, and the page. */
const shown: [PageElement, number][] = [];

/** Lets the page's observers, frames and answers all run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

const page = () =>
  (globalThis as unknown as { readonly document: Page }).document;

beforeAll(async () => {
  GlobalRegistrator.register({
    settings: { enableIframePageLoading: true },
    url: "https://app.test/",
  });
  const registry = (
    globalThis as unknown as {
      readonly customElements: {
        define: (name: string, element: unknown) => void;
      };
    }
  ).customElements;
  const define = registry.define.bind(registry);
  // The engine alone may define a name with no hyphen.
  registry.define = (name, element) => {
    define(name === "webview" ? "web-view" : name, element);
  };
  process.argv.push("--domicile-webview-tag");
  await mock.module("electron", () => ({
    ipcRenderer: {
      invoke: (_channel: string, ...call: Call) => {
        calls.push(call);
        switch (call[0]) {
          case "attach": {
            return Promise.resolve([
              nextId++,
              (call[1] as { src: string }).src,
            ]);
          }
          case "call": {
            return answer();
          }
          default: {
            return Promise.resolve();
          }
        }
      },
      on: (_channel: string, listener: typeof heard) => {
        heard = listener;
      },
      sendSync: (_channel: string, ...call: Call) => {
        calls.push(call);
        return "https://chat.test/now";
      },
    },
    webFrame: {
      defineWebview: (
        source: (
          hooks: unknown,
          show: (frame: PageElement, window: number) => void,
        ) => void,
        hooks: unknown,
      ) => {
        source(hooks, (frame, window) => {
          shown.push([frame, window]);
        });
      },
    },
  }));
  await import("./webview-preload.cjs");
});

afterEach(async () => {
  page().body.replaceChildren();
  await settled();
  calls.length = 0;
  shown.length = 0;
  answer = () => Promise.resolve(7);
});

afterAll(async () => {
  process.argv.splice(process.argv.indexOf("--domicile-webview-tag"), 1);
  await GlobalRegistrator.unregister();
});

/** A <webview> in the page, attached. */
const attached = async () => {
  page().body.innerHTML =
    '<web-view src="/a" partition="persist:x"></web-view>';
  const element = page().querySelector("web-view") as Webview | null;
  if (element === null) {
    throw new Error("the page has no webview");
  }
  await settled();
  return element;
};

/** What each load says of an element without the attributes. */
const PLAIN = { httpReferrer: "", userAgent: "" };

describe("webview-preload", () => {
  it("opens, shows, loads and closes an element's page", async () => {
    const element = await attached();
    const id = element.getWebContentsId();

    expect(calls).toContainEqual([
      "attach",
      expect.objectContaining({
        partition: "persist:x",
        src: "https://app.test/a",
      }),
    ]);
    expect(calls).toContainEqual(["load", id, "https://app.test/a", PLAIN]);
    const frame = element.shadowRoot?.querySelector("iframe");
    expect(shown).toEqual([[frame as PageElement, id]]);

    element.src = "https://chat.test/b";
    await settled();
    expect(calls).toContainEqual(["load", id, "https://chat.test/b", PLAIN]);

    element.remove();
    await settled();
    expect(calls).toContainEqual(["detach", id]);
    // The next page it shows needs a frame that showed none.
    expect(element.shadowRoot?.querySelector("iframe")).not.toBe(frame);
  });

  it("emits its page's events, with what each carries", async () => {
    const element = await attached();
    const seen: unknown[] = [];
    element.addEventListener("did-navigate", (event: Event) => {
      const { httpResponseCode, url } = event as unknown as {
        httpResponseCode: number;
        url: string;
      };
      seen.push([url, httpResponseCode]);
    });
    calls.length = 0;

    heard({}, element.getWebContentsId(), "did-navigate", [
      "https://chat.test/c",
      200,
      "OK",
    ]);
    await settled();

    expect(seen).toEqual([["https://chat.test/c", 200]]);
    expect(element.src).toBe("https://chat.test/c");
    // Where the page went is no load of the app's.
    expect(calls.filter(([kind]) => kind === "load")).toEqual([]);
  });

  it("focuses its page's frame as the app focuses the page", async () => {
    const element = await attached();
    const frame = element.shadowRoot?.querySelector("iframe");
    let isFocused = false;
    frame?.addEventListener("focus", () => {
      isFocused = true;
    });
    heard({}, element.getWebContentsId(), "focus", []);
    expect(isFocused).toBe(true);
  });

  it("answers its page's methods, at once or with a promise", async () => {
    const element = await attached();

    expect(element.getURL()).toBe("https://chat.test/now");
    expect(await element.insertCSS("a {}")).toBe(7);
    expect(calls.at(-1)).toEqual([
      "call",
      element.getWebContentsId(),
      "insertCSS",
      ["a {}"],
    ]);
  });

  it("carries bytes in what a method answers", async () => {
    const element = await attached();
    answer = () => Promise.resolve(new Uint8Array([1, 2]));
    expect(await element.insertCSS("")).toEqual(new Uint8Array([1, 2]));
  });

  it("answers a method of an element taken out meanwhile", async () => {
    const element = await attached();
    const { promise, resolve } = Promise.withResolvers<unknown>();
    answer = () => promise;
    const answered = element.insertCSS("");
    element.remove();
    resolve("key");
    expect(await answered).toBe("key");
  });

  it("opens a new page for the next src after its page closed itself", async () => {
    const element = await attached();
    const id = element.getWebContentsId();
    const frame = element.shadowRoot?.querySelector("iframe");
    let isTold = false;
    element.addEventListener("destroyed", () => {
      isTold = true;
      expect(() => element.getWebContentsId()).toThrow("dom-ready");
    });
    calls.length = 0;
    shown.length = 0;

    heard({}, id, "destroyed", []);
    expect(isTold).toBe(true);
    element.src = "/b";
    await settled();

    // One already gone needs no closing.
    expect(calls.map(([kind]) => kind)).toEqual(["attach", "load"]);
    expect(element.getWebContentsId()).not.toBe(id);
    const next = element.shadowRoot?.querySelector("iframe");
    expect(next).not.toBe(frame);
    expect(shown).toEqual([[next as PageElement, element.getWebContentsId()]]);
  });

  it("loads its page again as the app sets the same src", async () => {
    const element = await attached();
    calls.length = 0;
    element.setAttribute("src", "/a");
    await settled();
    expect(calls).toEqual([
      ["load", element.getWebContentsId(), "https://app.test/a", PLAIN],
    ]);
  });

  it("sends each load the referrer and user agent the element names", async () => {
    const element = await attached();
    calls.length = 0;
    element.setAttribute("httpreferrer", "https://from.test/");
    element.setAttribute("useragent", "Mine/1");
    element.src = "/b";
    expect(calls).toEqual([
      [
        "load",
        element.getWebContentsId(),
        "https://app.test/b",
        { httpReferrer: "https://from.test/", userAgent: "Mine/1" },
      ],
    ]);
  });

  it("opens in a shadow root as in the document", async () => {
    const holder = page().createElement("div") as PageElement & {
      readonly attachShadow: (options: { mode: string }) => PageElement;
    };
    page().body.append(holder);
    const element = page().createElement("web-view") as Webview;
    element.setAttribute("src", "/a");
    holder.attachShadow({ mode: "closed" }).append(element);
    await settled();
    expect(shown.map(([, id]) => id)).toEqual([element.getWebContentsId()]);
  });

  it("closes a page that opened after its element left", async () => {
    const element = page().createElement("web-view") as Webview;
    element.setAttribute("src", "/a");
    page().body.append(element);
    element.remove();
    await settled();
    expect(calls.map(([kind]) => kind)).toEqual(["attach", "detach"]);
    expect(shown).toEqual([]);
  });

  it("keeps its page's address and partition once it has one", async () => {
    const element = await attached();
    calls.length = 0;
    const reported = spyOn(globalThis, "reportError").mockReturnValue();
    element.setAttribute("src", "");
    element.partition = "persist:y";
    const said = reported.mock.calls.map(([error]) => String(error));
    reported.mockRestore();
    expect(element.getAttribute("src")).toBe("/a");
    expect(element.partition).toBe("persist:x");
    expect(said).toEqual([
      expect.stringContaining("partition cannot be changed"),
    ]);
    expect(calls).toEqual([]);
  });

  it("gives its page's picture", async () => {
    const element = await attached();
    answer = () =>
      Promise.resolve({ height: 2, png: new Uint8Array([1, 2]), width: 3 });
    const picture = await element.capturePage();
    expect(picture.isEmpty()).toBe(false);
    expect(picture.getSize()).toEqual({ height: 2, width: 3 });
    expect(picture.toDataURL()).toBe("data:image/png;base64,AQI=");
  });

  it("opens the elements after one whose src is no URL", async () => {
    page().body.innerHTML =
      '<web-view src="https://"></web-view><web-view src="/b"></web-view>';
    await settled();
    expect(
      calls
        .filter(([kind]) => kind === "attach")
        .map(([, params]) => (params as { src: string }).src),
    ).toEqual(["https://", "https://app.test/b"]);
  });

  it("says why before its page is attached", () => {
    const element = page().createElement("web-view") as Webview;
    expect(() => element.getURL()).toThrow("dom-ready");
  });
});
