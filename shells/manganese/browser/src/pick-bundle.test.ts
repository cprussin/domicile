import { describe, expect, it } from "bun:test";
import type { ElementAtPoint } from "@domicile-desktop/sdk/desktop/browser";
import { bundleFor, pageAddressOf, togglePick } from "./pick-bundle";

/** An element as `elementAt` answers, at a fixed box. */
const element = (tag: string, selector: string): ElementAtPoint => ({
  ancestors: [],
  box: { height: 32.4, width: 120, x: 10.6, y: 20 },
  selectors: [selector, `body > ${tag}:nth-of-type(1)`],
  tag,
});

const save = element("button", "#save");
const cancel = element("button", "#cancel");

describe("pageAddressOf", () => {
  it("drops the query and the fragment", () => {
    expect(
      pageAddressOf("https://example.com/account/settings?token=abc#billing"),
    ).toBe("https://example.com/account/settings");
  });

  it("drops a user name and password", () => {
    expect(pageAddressOf("https://ann:secret@example.com:8443/")).toBe(
      "https://example.com:8443/",
    );
  });

  it("keeps only the scheme of an address with no origin", () => {
    expect(pageAddressOf("data:text/html,<p>private</p>")).toBe("data:");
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
