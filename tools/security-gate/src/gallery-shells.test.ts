import { describe, expect, it } from "bun:test";

import { galleryShellFindings, SHELLS } from "./gallery-shells";

const HARBOR = {
  about: "A dock on the left.",
  layouts: ["floating"],
  name: "Harbor",
  package: "harbor-shell",
  permissions: ["apps", "sound"],
  read: "2.4.0",
  repository: "https://github.com/a/harbor",
};
const DOWN = { ...HARBOR, takenDown: "It copied passwords." };

const text = (listings: unknown) => `${JSON.stringify(listings, null, 2)}\n`;

const found = (before: string | undefined, after: string | undefined) =>
  galleryShellFindings([
    {
      path: SHELLS,
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
    },
  ]);

const whys = (before: unknown[], after: unknown[]) =>
  found(text(before), text(after)).map(({ why }) => why);

describe("galleryShellFindings", () => {
  it("holds a new shell, and says what it asks for", () => {
    expect(whys([], [HARBOR])).toEqual([
      "Harbor (harbor-shell 2.4.0, from https://github.com/a/harbor) is new, and may ask for: apps, sound.",
    ]);
    expect(whys([], [{ ...HARBOR, permissions: [] }])).toEqual([
      "Harbor (harbor-shell 2.4.0, from https://github.com/a/harbor) is new, and may ask for: nothing.",
    ]);
  });

  it("holds the first list of shells", () => {
    expect(found(undefined, text([HARBOR]))).toHaveLength(1);
    expect(found(undefined, text([]))).toEqual([]);
  });

  it.each<[string, object, string]>([
    [
      "more permissions",
      { permissions: ["apps", "screen", "sound"] },
      "may ask for more: screen",
    ],
    [
      "another repository",
      { repository: "https://github.com/b/harbor" },
      "moves from https://github.com/a/harbor",
    ],
    ["another version read", { read: "2.5.0" }, "was read at 2.4.0 before"],
    ["another name", { name: "Manganese" }, "was named Harbor"],
  ])("holds %s", (_name, change, why) => {
    const [only, ...others] = whys([HARBOR], [{ ...HARBOR, ...change }]);
    expect(only).toContain(why);
    expect(others).toEqual([]);
  });

  it("holds a shell that comes back", () => {
    expect(whys([DOWN], [HARBOR])[0]).toContain("comes back");
  });

  it("holds a second entry for a package that asks for more", () => {
    expect(
      whys(
        [HARBOR],
        [HARBOR, { ...HARBOR, permissions: ["apps", "screen", "sound"] }],
      ),
    ).toHaveLength(1);
  });

  it.each<[string, unknown[], unknown[]]>([
    ["nothing changed", [HARBOR], [HARBOR]],
    [
      "other words",
      [HARBOR],
      [{ ...HARBOR, about: "A dock.", layouts: ["tiling"] }],
    ],
    ["fewer permissions", [HARBOR], [{ ...HARBOR, permissions: ["apps"] }]],
    ["taking one down", [HARBOR], [DOWN]],
    ["removing one", [HARBOR], []],
  ])("passes %s", (_name, before, after) => {
    expect(whys(before, after)).toEqual([]);
  });

  it("signs what was judged, not the words beside it", () => {
    const [signed] = found(text([]), text([HARBOR]));
    const [reworded] = found(text([]), text([{ ...HARBOR, about: "A dock." }]));
    const [wider] = found(
      text([]),
      text([{ ...HARBOR, permissions: ["apps", "screen"] }]),
    );
    expect(reworded?.subject).toBe(signed?.subject ?? "");
    expect(wider?.subject).not.toBe(signed?.subject ?? "");
  });

  it("holds a list it can't read alike", () => {
    const [entry] = [JSON.stringify(HARBOR)];
    for (const after of [
      "not JSON",
      text({ shells: [HARBOR] }),
      text([{ ...HARBOR, package: 1 }]),
      text([{ ...HARBOR, allow: ["screen"] }]),
      // Two readers may each take a different one.
      `[${entry?.replace("{", '{"permissions": ["screen"], ')}]\n`,
    ]) {
      const [only, ...others] = found(text([HARBOR]), after);
      expect(only?.why).toContain("can't be read");
      expect(only?.subject).toBe(after);
      expect(others).toEqual([]);
    }
  });

  it("holds every shell when the list before can't be read", () => {
    expect(found("not JSON", text([HARBOR]))).toHaveLength(1);
  });

  it("passes a change to another file", () => {
    expect(
      galleryShellFindings([{ after: text([HARBOR]), path: "a.json" }]),
    ).toEqual([]);
  });
});
