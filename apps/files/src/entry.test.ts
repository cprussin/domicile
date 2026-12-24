import { describe, expect, it } from "bun:test";

import type { Entry } from "./entry";
import {
  EntryKind,
  entryOf,
  kindOf,
  Sort,
  sorted,
  trashedEntryOf,
  visible,
  zipNameOf,
} from "./entry";

const item = {
  kind: "file" as const,
  link: false,
  modified_ms: 5,
  name: "a.jpg",
  size: 3,
};

const entry = (name: string, more: Partial<Entry> = {}): Entry => ({
  ...entryOf(`/f/${name}`, { ...item, name }),
  ...more,
});

const names = (entries: readonly Entry[]) => entries.map(({ name }) => name);

describe(trashedEntryOf, () => {
  it("has the name it had, and says where it was", () => {
    expect(
      trashedEntryOf({
        deleted: "2026-12-22T21:30:00",
        item: { ...item, name: "a.2.jpg" },
        path: "/trash/files/a.2.jpg",
        was: "/home/me/a.jpg",
      }),
    ).toEqual({
      changed: new Date("2026-12-22T21:30:00").getTime(),
      kind: EntryKind.File,
      line: undefined,
      name: "a.jpg",
      path: "/trash/files/a.2.jpg",
      size: 3,
      was: "/home/me/a.jpg",
    });
  });

  it("keeps the trash's name when it doesn't say where it was", () => {
    expect(
      trashedEntryOf({
        deleted: undefined,
        item,
        path: "/trash/files/a.jpg",
        was: undefined,
      }),
    ).toMatchObject({ changed: undefined, name: "a.jpg", was: undefined });
  });
});

describe(sorted, () => {
  const folder = { kind: EntryKind.Folder };

  it("lists folders first and counts in names as people do", () => {
    expect(
      names(
        sorted(
          [entry("b10.txt"), entry("B2.txt"), entry("z", folder), entry("a")],
          Sort.Name,
        ),
      ),
    ).toEqual(["z", "a", "B2.txt", "b10.txt"]);
  });

  it("lists the newest first, and those of no known time last", () => {
    expect(
      names(
        sorted(
          [
            entry("old", { changed: 1 }),
            entry("unknown", { changed: undefined }),
            entry("new", { changed: 9 }),
          ],
          Sort.Newest,
        ),
      ),
    ).toEqual(["new", "old", "unknown"]);
  });

  it("lists the largest first", () => {
    expect(
      names(
        sorted(
          [entry("a", { size: 1 }), entry("b", { size: 2 })],
          Sort.Largest,
        ),
      ),
    ).toEqual(["b", "a"]);
  });

  it("lists by kind, then name", () => {
    expect(
      names(
        sorted([entry("b.png"), entry("c.mp3"), entry("a.png")], Sort.Kind),
      ),
    ).toEqual(["c.mp3", "a.png", "b.png"]);
  });
});

describe(visible, () => {
  it("leaves out hidden items unless they are to show", () => {
    const entries = [entry(".git"), entry("a")];
    expect(names(visible(entries, false))).toEqual(["a"]);
    expect(names(visible(entries, true))).toEqual([".git", "a"]);
  });
});

describe(kindOf, () => {
  it("names what an entry is", () => {
    expect(kindOf(entry("a.jpg"))).toBe("JPG image");
    expect(kindOf(entry("a.jpg", { kind: EntryKind.Folder }))).toBe("Folder");
    expect(kindOf(entry("a", { kind: EntryKind.BrokenLink }))).toBe(
      "Broken link",
    );
    expect(kindOf(entry("a", { kind: EntryKind.Special }))).toBe("System file");
  });
});

describe(zipNameOf, () => {
  it("is one item's name without its ending, and Archive for more", () => {
    const folder = entry("v1.2", { kind: EntryKind.Folder });
    expect(zipNameOf([entry("a.jpg")])).toBe("a.zip");
    expect(zipNameOf([entry(".profile")])).toBe(".profile.zip");
    expect(zipNameOf([folder])).toBe("v1.2.zip");
    expect(zipNameOf([entry("a.jpg"), folder])).toBe("Archive.zip");
  });
});
