import { expect, test } from "bun:test";

import { describePermissions, madeBy, versionLine } from "./describe";

test("splits what a shell asks for from what it can always do", () => {
  expect(describePermissions(["screen", "sound"])).toEqual({
    always: ["Control sound"],
    asked: ["See your screen"],
  });
});

test("names the one website a permission is for", () => {
  expect(
    describePermissions(["signed-in-pages https://mail.google.com"]).asked,
  ).toEqual(["Use mail.google.com as you"]);
});

test("counts a permission it has no words for as asked", () => {
  expect(describePermissions(["not-yet-known"])).toEqual({
    always: [],
    asked: ["Use “not-yet-known”"],
  });
});

test("a shell is made by who holds its repository", () => {
  expect(
    madeBy({ repository: "https://github.com/harbor-desktop/shell" }),
  ).toBe("harbor-desktop");
});

test("says when a version came out", () => {
  expect(
    versionLine({ published: "2026-12-20T23:30:00.000Z", version: "2.4.0" }),
  ).toBe("2.4.0, December 20, 2026");
});
