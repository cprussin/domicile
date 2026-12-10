import { describe, expect, it } from "bun:test";
import type { ConfigOverride } from "@domicile-desktop/sdk/desktop/config";
import { hideOnSite, hideRuleFor, unhideOnSite } from "./hide-rule";

const banner = {
  selectors: ["#banner", ":root > body > div:nth-of-type(2)"],
  tag: "div",
};

describe("hideRuleFor", () => {
  it("hides the element's best selector on the address's host", () => {
    expect(
      hideRuleFor(
        "https://www.example.test:8443/news/today?page=2#top",
        banner,
      ),
    ).toBe("www.example.test###banner");
  });

  it("hides on a plain http site too", () => {
    expect(hideRuleFor("http://example.test/", banner)).toBe(
      "example.test###banner",
    );
  });

  it("refuses an address that is not a website's", () => {
    for (const address of [
      "domicile://home/",
      "file:///home/user/page.html",
      "about:blank",
    ]) {
      expect(() => hideRuleFor(address, banner)).toThrow();
    }
  });

  it("refuses a click over no element", () => {
    expect(() => hideRuleFor("https://example.test/", undefined)).toThrow();
  });

  it("refuses an element named only by its place in the page", () => {
    expect(() =>
      hideRuleFor("https://example.test/", {
        selectors: [":root > body > div:nth-of-type(2) > a"],
        tag: "a",
      }),
    ).toThrow();
  });

  it("refuses to hide the whole page", () => {
    for (const tag of ["html", "body"]) {
      expect(() =>
        hideRuleFor("https://example.test/", { selectors: [tag], tag }),
      ).toThrow();
    }
  });
});

/**
 * The compositor's temporary changes of `browser.block_rules` over a config
 * file that lists `file` there (`null` for nothing), as `domicile.config`
 * answers them: a change to the file's own list ends the change. Keeps each
 * list it was asked to set.
 */
const configOver = (file: readonly string[] | null) => {
  const sets: unknown[] = [];
  let change: unknown;
  const answer = (): readonly ConfigOverride[] =>
    change === undefined
      ? []
      : [{ path: ["browser", "block_rules"], value: change, written: file }];
  return {
    overrides: () => Promise.resolve(answer()),
    sets,
    setOverride: (path: readonly (string | number)[], value: unknown) => {
      expect(path).toEqual(["browser", "block_rules"]);
      sets.push(value);
      change =
        JSON.stringify(value) === JSON.stringify(file) ? undefined : value;
      return Promise.resolve(answer());
    },
    /** The list the page gets: the change, else the file's. */
    rules: () => (change === undefined ? (file ?? []) : change),
  };
};

describe("hideOnSite", () => {
  it("adds the rule to the list an earlier change left", async () => {
    const config = configOver(["||ads.example^"]);
    await config.setOverride(["browser", "block_rules"], ["a.test##.promo"]);
    await hideOnSite(config, "example.test###banner");
    expect(config.rules()).toEqual(["a.test##.promo", "example.test###banner"]);
  });

  it("adds a rule the list has only once", async () => {
    const config = configOver([]);
    await config.setOverride(["browser", "block_rules"], ["a.test##.promo"]);
    await hideOnSite(config, "a.test##.promo");
    expect(config.rules()).toEqual(["a.test##.promo"]);
  });

  it("changes the list once when the file lists no rules", async () => {
    const config = configOver(null);
    await hideOnSite(config, "example.test###banner");
    expect(config.sets).toEqual([["example.test###banner"]]);
    expect(config.rules()).toEqual(["example.test###banner"]);
  });

  it("changes the list once when the file lists the rule alone", async () => {
    const config = configOver(["example.test###banner"]);
    await hideOnSite(config, "example.test###banner");
    expect(config.sets).toEqual([["example.test###banner"]]);
    expect(config.rules()).toEqual(["example.test###banner"]);
  });

  it("keeps the file's own rules", async () => {
    const config = configOver(["||ads.example^", "@@||example.org/ads.js"]);
    await hideOnSite(config, "example.test###banner");
    expect(config.rules()).toEqual([
      "||ads.example^",
      "@@||example.org/ads.js",
      "example.test###banner",
    ]);
  });
});

describe("unhideOnSite", () => {
  it("takes the rule a hide added back out", async () => {
    const config = configOver(["||ads.example^"]);
    await hideOnSite(config, "example.test###banner");
    await unhideOnSite(config, "example.test###banner");
    expect(config.rules()).toEqual(["||ads.example^"]);
  });

  it("keeps the rules an earlier change added", async () => {
    const config = configOver([]);
    await config.setOverride(["browser", "block_rules"], ["a.test##.promo"]);
    await hideOnSite(config, "example.test###banner");
    await unhideOnSite(config, "example.test###banner");
    expect(config.rules()).toEqual(["a.test##.promo"]);
  });

  it("leaves the list alone once no change holds the rule", async () => {
    const config = configOver(["||ads.example^"]);
    await unhideOnSite(config, "example.test###banner");
    expect(config.sets).toEqual([]);
  });
});
