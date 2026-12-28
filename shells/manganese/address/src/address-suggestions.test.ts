import { describe, expect, it } from "bun:test";

import { AddressSuggestion, addressSuggestions } from "./address-suggestions";

/** Where a window has been, oldest first. */
const SHOWN = [
  "https://example.com",
  "https://docs.example.com/guide",
  "https://news.ycombinator.com",
];

/** What the browser finds in the history, best first. */
const FOUND = [
  { title: "The guide", url: "https://docs.example.com/guide" },
  { title: "", url: "https://example.com/" },
];

describe("addressSuggestions", () => {
  describe("with nothing typed", () => {
    it("offers where the window has been, most recent first", () => {
      // On focus the user is most likely going back to a recent page.
      expect(addressSuggestions("", SHOWN, [])).toStrictEqual([
        AddressSuggestion.Visited("https://news.ycombinator.com", ""),
        AddressSuggestion.Visited("https://docs.example.com/guide", ""),
        AddressSuggestion.Visited("https://example.com", ""),
      ]);
    });

    it("offers a page gone back to once", () => {
      const wentBack = [...SHOWN, "https://example.com"];

      expect(addressSuggestions("", wentBack, [])).toStrictEqual([
        AddressSuggestion.Visited("https://example.com", ""),
        AddressSuggestion.Visited("https://news.ycombinator.com", ""),
        AddressSuggestion.Visited("https://docs.example.com/guide", ""),
      ]);
    });

    it("offers nothing at all when the window has been nowhere", () => {
      expect(addressSuggestions("  ", [], [])).toStrictEqual([]);
    });
  });

  describe("with something typed", () => {
    // What Enter would do always comes first, as in Chromium.
    it("leads with the address the typed line would load", () => {
      expect(
        addressSuggestions("docs.example.com", SHOWN, FOUND)[0],
      ).toStrictEqual(AddressSuggestion.Site("https://docs.example.com"));
    });

    it("leads with the search the typed line would run when it is not an address, then what the browser found", () => {
      expect(addressSuggestions("the gui", SHOWN, FOUND)).toStrictEqual([
        AddressSuggestion.Search(
          "the gui",
          "https://google.com/search?q=the%20gui",
        ),
        AddressSuggestion.Visited(
          "https://docs.example.com/guide",
          "The guide",
        ),
        AddressSuggestion.Visited("https://example.com/", ""),
      ]);
    });

    it("leaves the window's own pages to the browser to find", () => {
      expect(addressSuggestions("ycombinator", SHOWN, [])).toStrictEqual([
        AddressSuggestion.Search(
          "ycombinator",
          "https://google.com/search?q=ycombinator",
        ),
      ]);
    });

    it("offers the typed address once, not twice", () => {
      // The history spells it with a slash.
      expect(
        addressSuggestions("https://example.com", SHOWN, FOUND.slice(1)),
      ).toStrictEqual([AddressSuggestion.Site("https://example.com")]);
    });

    it("keeps the list a list rather than a history", () => {
      // Lines past the first few are rarely the answer.
      const many = Array.from({ length: 30 }, (_, index) => ({
        title: "",
        url: `https://example.com/${index.toString()}`,
      }));

      expect(addressSuggestions("example.com/", [], many).length).toBeLessThan(
        8,
      );
    });
  });
});
