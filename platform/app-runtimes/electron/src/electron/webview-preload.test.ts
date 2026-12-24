import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  mock,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// The page's half, in a page whose preload shares its world: the one world's
// listeners and members, over a stand-in for the host.

type Call = readonly [string, ...unknown[]];
/** What the test uses of a page: the DOM's types would change Node's, package-wide. */
type PageElement = EventTarget & {
  innerHTML: string;
  readonly append: (child: PageElement) => void;
  readonly hasAttribute: (name: string) => boolean;
  readonly remove: () => void;
  readonly replaceChildren: () => void;
  readonly setAttribute: (name: string, value: string) => void;
};
type Page = {
  readonly body: PageElement;
  readonly createElement: (name: string) => PageElement;
  readonly querySelector: (selector: string) => PageElement | null;
};
/** The element as an app uses it. */
type Webview = PageElement & {
  src: string;
  readonly getURL: () => string;
  readonly getWebContentsId: () => number;
  readonly insertCSS: (css: string) => Promise<unknown>;
};

const calls: Call[] = [];
let heard: (event: unknown, ...args: unknown[]) => void = () => undefined;
let nextId = 5;
/** What the host answers a call with. */
let answer: () => Promise<unknown> = () => Promise.resolve(7);
let zoom = 1;
const bounds = { height: 300, left: 10, top: 20, width: 400, x: 10, y: 20 };
/** What the page shows over every point, for elementFromPoint. */
let over: PageElement | undefined;

/** Lets the page's observers, frames and answers all run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

const page = () =>
  (globalThis as unknown as { readonly document: Page }).document;

beforeAll(async () => {
  GlobalRegistrator.register({ url: "https://app.test/" });
  Object.assign(page(), {
    elementFromPoint: () => over ?? page().querySelector("webview"),
  });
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
    webFrame: { getZoomFactor: () => zoom },
  }));
  await import("./webview-preload.cjs");
});

afterEach(async () => {
  page().body.replaceChildren();
  await settled();
  calls.length = 0;
  over = undefined;
  answer = () => Promise.resolve(7);
  zoom = 1;
});

afterAll(async () => {
  process.argv.splice(process.argv.indexOf("--domicile-webview-tag"), 1);
  await GlobalRegistrator.unregister();
});

/** A <webview> in the page, attached. */
const attached = async () => {
  page().body.innerHTML = '<webview src="/a" partition="persist:x"></webview>';
  const element = page().querySelector("webview") as Webview | null;
  if (element === null) {
    throw new Error("the page has no webview");
  }
  // happy-dom lays nothing out.
  Object.assign(element, {
    checkVisibility: () => true,
    getBoundingClientRect: () => bounds,
  });
  await settled();
  return element;
};

describe("webview-preload", () => {
  it("opens, places, loads and closes an element's page", async () => {
    const element = await attached();
    const id = element.getWebContentsId();

    expect(calls).toContainEqual([
      "attach",
      expect.objectContaining({
        partition: "persist:x",
        src: "https://app.test/a",
      }),
    ]);
    expect(calls).toContainEqual(["load", id, "https://app.test/a"]);
    expect(calls).toContainEqual([
      "place",
      id,
      { height: 300, width: 400, x: 10, y: 20 },
    ]);

    element.src = "https://chat.test/b";
    await settled();
    expect(calls).toContainEqual(["load", id, "https://chat.test/b"]);

    element.remove();
    await settled();
    expect(calls).toContainEqual(["detach", id]);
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

  it("loads its page again as the app sets the same src", async () => {
    const element = await attached();
    calls.length = 0;
    element.setAttribute("src", "/a");
    await settled();
    expect(calls).toEqual([
      ["load", element.getWebContentsId(), "https://app.test/a"],
    ]);
  });

  it("places its page again as the page's zoom changes", async () => {
    const element = await attached();
    calls.length = 0;
    zoom = 2;
    (globalThis as unknown as EventTarget).dispatchEvent(new Event("resize"));
    await settled();
    expect(calls).toEqual([
      [
        "place",
        element.getWebContentsId(),
        { height: 300, width: 400, x: 10, y: 20 },
      ],
    ]);
  });

  it("opens the elements after one whose src is no URL", async () => {
    page().body.innerHTML =
      '<webview src="https://"></webview><webview src="/b"></webview>';
    await settled();
    expect(
      calls
        .filter(([kind]) => kind === "attach")
        .map(([, params]) => (params as { src: string }).src),
    ).toEqual(["https://", "https://app.test/b"]);
  });

  it("says why before its page is attached, and gives no other element members", () => {
    const element = page().createElement("webview") as Webview;

    expect(() => element.getURL()).toThrow("dom-ready");
    const other = page().createElement("unknown") as unknown as Webview;
    expect(other.getURL).toBeUndefined();
    other.src = "mine";
    expect(other.src).toBe("mine");
    expect(other.hasAttribute("src")).toBe(false);
  });

  it("hides its page under what the app shows over it", async () => {
    const element = await attached();
    const id = element.getWebContentsId();

    over = page().createElement("dialog");
    page().body.append(over);
    await settled();
    expect(calls.at(-1)).toEqual(["place", id, null]);

    over.remove();
    over = undefined;
    await settled();
    expect(calls.at(-1)).toEqual([
      "place",
      id,
      { height: 300, width: 400, x: 10, y: 20 },
    ]);
  });
});
