import { describe, expect, it } from "bun:test";

import type { DomicilePointedElement } from "@domicile-desktop/sdk/domicile-host";

import {
  HideReach,
  hiddenParts,
  isHideable,
  sectionAround,
} from "./hide-reach";

const element = (
  overrides: Partial<DomicilePointedElement> = {},
): DomicilePointedElement => ({
  ancestors: [],
  box: new DOMRect(10, 10, 100, 40),
  name: "Harbor cruise",
  ref: "1",
  role: "link",
  selectors: ["#cruise", "a:nth-child(2)"],
  similar: ".promo",
  tag: "a",
  ...overrides,
});

describe(isHideable, () => {
  it("refuses the whole page and what no selector reaches", () => {
    expect(isHideable(element())).toBeTrue();
    expect(isHideable(element({ tag: "body" }))).toBeFalse();
    expect(isHideable(element({ tag: "html" }))).toBeFalse();
    expect(isHideable(element({ selectors: [] }))).toBeFalse();
  });
});

describe(hiddenParts, () => {
  it("hides each pick by the selector likeliest to last", () => {
    expect(
      hiddenParts(HideReach.Picked, [
        element(),
        element({ name: "", role: "", selectors: ["#ad"], tag: "aside" }),
      ]),
    ).toEqual([
      { name: "Harbor cruise", selector: "#cruise" },
      { name: "Aside", selector: "#ad" },
    ]);
  });

  it("names a nameless box in words, not by its tag", () => {
    expect(
      hiddenParts(HideReach.Similar, [
        element({ name: "", role: "generic", tag: "div" }),
      ]),
    ).toEqual([
      {
        name: "Part of the page, and everything like it",
        selector: ".promo",
      },
    ]);
  });

  it("hides everything like the picks, each kind once", () => {
    expect(
      hiddenParts(HideReach.Similar, [element(), element({ name: "Ferry" })]),
    ).toEqual([
      { name: "Harbor cruise, and everything like it", selector: ".promo" },
    ]);
  });

  it("hides a pick with nothing like it alone", () => {
    expect(hiddenParts(HideReach.Similar, [element({ similar: "" })])).toEqual([
      { name: "Harbor cruise", selector: "#cruise" },
    ]);
  });
});

describe(sectionAround, () => {
  const around = (ref: string, tag: string, box: DOMRect) => ({
    box,
    name: "",
    ref,
    role: "",
    tag,
  });

  it("is the nearest element bigger than the pick", () => {
    expect(
      sectionAround(
        element({
          ancestors: [
            around("2", "div", new DOMRect(10, 10, 100, 41)),
            around("3", "section", new DOMRect(0, 0, 300, 400)),
            around("4", "main", new DOMRect(0, 0, 900, 900)),
          ],
        }),
      ),
    ).toBe("3");
  });

  it("is never the whole page", () => {
    expect(
      sectionAround(
        element({
          ancestors: [around("2", "body", new DOMRect(0, 0, 9e3, 9e3))],
        }),
      ),
    ).toBeUndefined();
  });
});
