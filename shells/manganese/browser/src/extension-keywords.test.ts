import { describe, expect, it } from "bun:test";
import {
  extensionDoes,
  extensionLineOf,
  extensionTypingFor,
} from "./extension-keywords";

const GITHUB = {
  description: "Search GitHub for %s",
  id: "a",
  keyword: "gh",
  name: "GitHub",
};

describe("extensionLineOf", () => {
  it("is the text after a keyword and a space", () => {
    expect(extensionLineOf("gh open issues ", [GITHUB])).toStrictEqual({
      extension: GITHUB,
      text: "open issues ",
    });
    expect(extensionLineOf(" GH  x", [GITHUB])?.text).toBe("x");
    expect(extensionLineOf("gh ", [GITHUB])?.text).toBe("");
  });

  it("is nothing for a keyword still being typed, or one inside a word", () => {
    expect(extensionLineOf("gh", [GITHUB])).toBeUndefined();
    expect(extensionLineOf("ghost x", [GITHUB])).toBeUndefined();
    expect(extensionLineOf("open gh x", [GITHUB])).toBeUndefined();
    expect(extensionLineOf("", [GITHUB])).toBeUndefined();
  });

  it("gives a keyword two extensions have to the first", () => {
    const newer = { ...GITHUB, id: "b" };

    expect(extensionLineOf("gh x", [newer, GITHUB])?.extension.id).toBe("b");
  });
});

describe("extensionDoes", () => {
  it("puts the text in its place, as typed", () => {
    expect(extensionDoes("Search GitHub for %s", "$& %s")).toBe(
      "Search GitHub for $& %s",
    );
    expect(extensionDoes("", "x")).toBe("x");
  });
});

describe("extensionTypingFor", () => {
  it("is nothing from an engine without extensions' keywords", () => {
    expect(
      extensionTypingFor(document.createElement("webview")),
    ).toBeUndefined();
  });

  it("asks the page, and refuses an answer of another shape", async () => {
    const view = Object.assign(document.createElement("webview"), {
      extensionKeywords: () => Promise.resolve([GITHUB]),
      suggestFromExtension: () => Promise.resolve({}),
    });
    const typing = extensionTypingFor(view);

    expect(await typing?.list()).toStrictEqual([GITHUB]);
    await expect(typing?.suggest("a", "x")).rejects.toThrow();
  });
});
