import { expect, test } from "bun:test";

import type { GalleryIndex } from "./gallery-index";
import { report } from "./report";

const held = { name: "Harbor", package: "harbor-shell", version: "2.5.0" };
const shell = { name: "Harbor", package: "harbor-shell", version: "2.4.0" };
const index = (changes: object) =>
  ({ held: [], shells: [], takenDown: [], ...changes }) as GalleryIndex;

test("names what each shell shows", () => {
  expect(report(index({ shells: [shell] }))).toEqual({
    lines: ["Harbor (harbor-shell) shows 2.4.0"],
    passes: true,
  });
});

test("a held update still passes while an earlier version shows", () => {
  expect(
    report(
      index({
        held: [{ ...held, why: "asks for more: screen" }],
        shells: [shell],
      }),
    ),
  ).toEqual({
    lines: [
      "Harbor (harbor-shell) shows 2.4.0",
      "Harbor (harbor-shell) 2.5.0 is held: it asks for more: screen",
    ],
    passes: true,
  });
});

test("a shell with nothing to show fails", () => {
  expect(
    report(index({ held: [{ ...held, why: "names no license" }] })),
  ).toEqual({
    lines: ["Harbor (harbor-shell) 2.5.0 is held: it names no license"],
    passes: false,
  });
});

test("a shell taken down passes", () => {
  expect(
    report(index({ takenDown: [{ ...shell, why: "It copied passwords." }] })),
  ).toEqual({
    lines: ["Harbor (harbor-shell) is taken down: It copied passwords."],
    passes: true,
  });
});
