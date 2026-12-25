import { describe, expect, it } from "bun:test";
import {
  fakeBrowserWindow,
  fakeWindow,
} from "@domicile-desktop/sdk/fake-desktop";

import { openWindows, WindowKind } from "./open-window";

const named = (appId: string) => ({ icon: undefined, name: `App ${appId}` });

describe("openWindows", () => {
  it("lists apps and pages together, and leaves popups to their window", () => {
    const listed = openWindows(
      [
        fakeWindow("term", { desktopId: "foot", title: "~" }),
        fakeWindow("menu", { parent: "term" }),
      ],
      [fakeBrowserWindow("7", "https://example.com/a", { title: "Example" })],
      named,
    );
    expect(
      listed.map(({ app, id, kind, title }) => [kind, id, app.name, title]),
    ).toEqual([
      [WindowKind.App, "app:term", "App foot", "~"],
      [WindowKind.Page, "page:7", "Web", "Example"],
    ]);
  });

  it("calls a page with no title by its site, and an app window by its app", () => {
    const listed = openWindows(
      [],
      [
        fakeBrowserWindow("1", "https://example.com/a"),
        fakeBrowserWindow("2", "https://mail.example.com/", {
          appId: "mail",
          isApp: true,
          title: "Inbox",
        }),
        fakeBrowserWindow("3", "about:blank"),
      ],
      named,
    );
    expect(listed.map(({ app, title }) => [app.name, title])).toEqual([
      ["Web", "example.com"],
      ["App mail", "Inbox"],
      ["Web", "New page"],
    ]);
  });

  it("knows the window each was opened from", () => {
    const listed = openWindows(
      [
        fakeWindow("main"),
        fakeWindow("dialog", { dialog: true, transientFor: "main" }),
      ],
      [
        fakeBrowserWindow("1", "https://a.example/"),
        fakeBrowserWindow("2", "https://b.example/", { opener: "1" }),
      ],
      named,
    );
    expect(listed.map(({ opener }) => opener)).toEqual([
      undefined,
      "app:main",
      undefined,
      "page:1",
    ]);
    expect(listed.map(({ dialog }) => dialog)).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });
});
