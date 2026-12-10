import { describe, expect, it } from "bun:test";
import type { ElementAtPoint } from "@domicile-desktop/sdk/desktop/browser";
import { bundleFor, togglePick } from "./pick-bundle";

/** An element as `elementAt` answers, at a fixed box. */
const element = (tag: string, selector: string): ElementAtPoint => ({
  ancestors: [],
  box: { height: 32.4, width: 120, x: 10.6, y: 20 },
  selectors: [selector, `body > ${tag}:nth-of-type(1)`],
  tag,
});

const save = element("button", "#save");
const cancel = element("button", "#cancel");

describe("bundleFor's Page line", () => {
  /** The first line of the bundle for a page at `address`. */
  const pageLineFor = (address: string): string | undefined =>
    bundleFor({ address, note: "", picks: [], window: "7" }).split("\n")[0];

  it("drops the query and the fragment", () => {
    expect(
      pageLineFor("https://example.com/account/settings?token=abc#billing"),
    ).toBe("Page: https://example.com/account/settings");
  });

  it("drops a user name and password", () => {
    expect(pageLineFor("https://ann:secret@example.com:8443/")).toBe(
      "Page: https://example.com:8443/",
    );
  });

  it("keeps only the scheme of an address with no origin", () => {
    expect(pageLineFor("data:text/html,<p>private</p>")).toBe("Page: data:");
  });

  it("keeps a local file's path", () => {
    expect(pageLineFor("file:///home/ann/site/index.html?x=1")).toBe(
      "Page: file:///home/ann/site/index.html",
    );
  });

  it("keeps only the scheme of a blob address", () => {
    expect(pageLineFor("blob:https://example.com/0b6c6c1e")).toBe(
      "Page: blob:",
    );
  });
});

describe("togglePick", () => {
  it("adds an element at the end", () => {
    expect(togglePick([save], cancel)).toEqual([save, cancel]);
  });

  it("takes out an element already picked", () => {
    expect(togglePick([save, cancel], element("button", "#save"))).toEqual([
      cancel,
    ]);
  });
});

describe("bundleFor", () => {
  it("names the page, the window, the note and each pick in order", () => {
    expect(
      bundleFor({
        address: "https://example.com/settings?token=abc#top",
        note: " Make this button match that one. ",
        picks: [save, cancel],
        window: "7",
      }),
    ).toBe(
      [
        "Page: https://example.com/settings",
        "Window: 7",
        "Note: Make this button match that one.",
        "",
        "1. button #save at 11,20 size 120x32",
        "2. button #cancel at 11,20 size 120x32",
      ].join("\n"),
    );
  });

  it("leaves out an empty note", () => {
    expect(
      bundleFor({
        address: "https://example.com/",
        note: "  ",
        picks: [save],
        window: "7",
      }),
    ).toBe(
      [
        "Page: https://example.com/",
        "Window: 7",
        "",
        "1. button #save at 11,20 size 120x32",
      ].join("\n"),
    );
  });
});
