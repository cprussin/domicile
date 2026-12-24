import { expect, test } from "bun:test";
import { WEBVIEW_ZOOM_CHANGE_EVENT } from "@domicile-desktop/sdk/webview-element";

import { standInForWindows } from "./stand-ins";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a webview shows its window's page in a frame, and follows it to a new one", async () => {
  const root = document.createElement("div");
  const stop = standInForWindows(root, {
    apps: {},
    pageOf: (window) => (window === "3" ? "/desk/faster" : undefined),
  });
  const view = document.createElement("webview");
  view.setAttribute("window", "3");
  root.append(view);
  await settle();

  expect(view.querySelector("iframe")?.getAttribute("src")).toBe(
    "/desk/faster",
  );
  view.setAttribute("src", "/desk/proof");
  await settle();
  expect(view.querySelector("iframe")?.getAttribute("src")).toBe("/desk/proof");
  stop();
});

test("a webview answers what the browser window asks of it, and says its zoom is read", async () => {
  const root = document.createElement("div");
  const stop = standInForWindows(root, { apps: {}, pageOf: () => undefined });
  const view = document.createElement("webview");
  let zoomSaid = false;
  view.addEventListener(WEBVIEW_ZOOM_CHANGE_EVENT, () => {
    zoomSaid = true;
  });
  root.append(view);
  await settle();

  const asked = view as unknown as { zoom: number; reload: () => void };
  expect(asked.zoom).toBe(1);
  expect(() => asked.reload()).not.toThrow();
  expect(zoomSaid).toBe(true);
  stop();
});

test("an app shows the page standing in for it, and one with none shows nothing", async () => {
  const root = document.createElement("div");
  const stop = standInForWindows(root, {
    apps: { foot: "/desk/app/terminal" },
    pageOf: () => undefined,
  });
  const foot = document.createElement("app");
  foot.setAttribute("app-id", "foot");
  const other = document.createElement("app");
  other.setAttribute("app-id", "gimp");
  root.append(foot, other);
  await settle();

  expect(foot.querySelector("iframe")?.getAttribute("src")).toBe(
    "/desk/app/terminal",
  );
  expect(other.querySelector("iframe")).toBeNull();
  stop();
});
