import { expect, test } from "bun:test";

import { isShowcase, SHOWCASE, tryAt } from "./showcase-names";

test("knows the desktops to try, and nothing else", () => {
  expect(SHOWCASE.every(isShowcase)).toBe(true);
  expect(isShowcase("manganese")).toBe(false);
});

test("runs each desktop on a page of its own", () => {
  expect(tryAt("atlas")).toBe("/desk/try/atlas");
});
