import { expect, test } from "bun:test";

import { compareVersions, isRelease } from "./version";

test("orders versions by number, not by letter", () => {
  expect(
    ["2.10.0", "2.9.1", "10.0.0", "2.9.0"].toSorted(compareVersions),
  ).toEqual(["2.9.0", "2.9.1", "2.10.0", "10.0.0"]);
});

test("a release has three numbers and nothing else", () => {
  expect(
    ["1.2.3", "1.2.3-beta.1", "1.2", "01.2.3", "1.2.3+a"].map(isRelease),
  ).toEqual([true, false, false, false, false]);
});
