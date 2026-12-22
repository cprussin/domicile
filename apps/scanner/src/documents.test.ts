import { describe, expect, it } from "bun:test";

import type { Documents } from "./documents";
import {
  Every,
  everyOther,
  pagesBetween,
  withCopies,
  withInserted,
  withJoined,
  withJoinedAbove,
  withMoved,
  withName,
  withNewDocument,
  withoutDocument,
  withoutPages,
  withPages,
  withReplaced,
  withReversed,
  withSplit,
  withSplitEvery,
  withTurned,
} from "./documents";

const page = (id: string) => ({
  dpi: 300,
  height: 2,
  id,
  path: `/pages/${id}.png`,
  turned: 0 as const,
  width: 1,
});

/** Documents named 1, 2, … each with a page for each letter. */
const documents = (...letters: string[]): Documents =>
  letters.map((pages, index) => ({
    id: String(index + 1),
    name: undefined,
    pages: [...pages].map(page),
  }));

/** Each document's pages as letters. */
const letters = (made: Documents) =>
  made.map(({ pages }) => pages.map(({ id }) => id).join(""));

const picks = (ids: string) => new Set(ids);

/** Gives x, y, z… */
const newId = () => {
  const ids = "xyzuvw".split("");
  return () => ids.shift() ?? "";
};

describe("documents", () => {
  it("takes pages at the end, in a first document if there is none", () => {
    expect(letters(withPages([], [page("a")], newId()))).toEqual(["a"]);
    expect(
      letters(withPages(documents("a", "b"), [page("c")], newId())),
    ).toEqual(["a", "bc"]);
    expect(withPages([], [], newId())).toEqual([]);
  });

  it("turns pages round and round", () => {
    const [left] = withTurned(documents("ab"), picks("a"), -1);
    expect(left?.pages.map(({ turned }) => turned)).toEqual([3, 0]);
    const [back] = withTurned(left === undefined ? [] : [left], picks("a"), 1);
    expect(back?.pages[0]?.turned).toBe(0);
  });

  it("removes pages, and documents left empty", () => {
    expect(
      letters(withoutPages(documents("ab", "c", "d"), picks("ac"))),
    ).toEqual(["b", "d"]);
    expect(letters(withoutDocument(documents("ab", "c"), "1"))).toEqual(["c"]);
  });

  it("copies pages beside themselves", () => {
    expect(letters(withCopies(documents("abc"), picks("ac"), newId()))).toEqual(
      ["axbcy"],
    );
  });

  it("puts halves in a page's place", () => {
    expect(
      letters(withReplaced(documents("abc"), "b", [page("l"), page("r")])),
    ).toEqual(["alrc"]);
  });

  it("inserts a page after those picked, or at the end", () => {
    const some = documents("abc", "d");
    expect(
      letters(withInserted(some, picks("ab"), [page("n")], newId())),
    ).toEqual(["abnc", "d"]);
    expect(
      letters(withInserted(some, picks(""), [page("n")], newId())),
    ).toEqual(["abc", "dn"]);
  });

  describe(withMoved, () => {
    it("moves within a document", () => {
      expect(
        letters(withMoved(documents("abcd"), picks("d"), "1", "b")),
      ).toEqual(["adbc"]);
    });

    it("gathers pages into another, dropping one left empty", () => {
      expect(
        letters(withMoved(documents("ab", "c", "de"), picks("ac"), "3", "e")),
      ).toEqual(["b", "dace"]);
    });

    it("moves to the end", () => {
      expect(
        letters(withMoved(documents("ab", "c"), picks("a"), "2", undefined)),
      ).toEqual(["b", "ca"]);
    });

    it("leaves pages dropped on themselves", () => {
      const some = documents("abc");
      expect(withMoved(some, picks("ab"), "1", "b")).toBe(some);
    });
  });

  it("puts pages in a document of their own", () => {
    expect(
      letters(withNewDocument(documents("abc", "d"), picks("bd"), newId())),
    ).toEqual(["ac", "bd"]);
  });

  it("splits before a page, but not before the first", () => {
    expect(letters(withSplit(documents("abc", "d"), "b", newId()))).toEqual([
      "a",
      "bc",
      "d",
    ]);
    expect(letters(withSplit(documents("abc"), "a", newId()))).toEqual(["abc"]);
  });

  it("splits every few pages", () => {
    const split = withSplitEvery(documents("abcde", "f"), 2, newId());
    expect(letters(split)).toEqual(["ab", "cd", "e", "f"]);
    expect(split[0]?.id).toBe("1");
  });

  it("joins all, or one with the one above", () => {
    expect(letters(withJoined(documents("a", "b", "c")))).toEqual(["abc"]);
    expect(letters(withJoinedAbove(documents("a", "b", "c"), "2"))).toEqual([
      "ab",
      "c",
    ]);
    expect(letters(withJoinedAbove(documents("a", "b"), "1"))).toEqual([
      "a",
      "b",
    ]);
  });

  it("reverses each document, or the pages picked in their places", () => {
    expect(letters(withReversed(documents("abc", "de"), picks("")))).toEqual([
      "cba",
      "ed",
    ]);
    expect(letters(withReversed(documents("abcd"), picks("acd")))).toEqual([
      "dbca",
    ]);
  });

  it("names a document, and takes the name back", () => {
    const [named] = withName(documents("a"), "1", "Lease");
    expect(named?.name).toBe("Lease");
    const [bare] = withName(documents("a"), "1", " ");
    expect(bare?.name).toBeUndefined();
  });

  it("picks every other page of each document", () => {
    expect(everyOther(documents("abc", "de"), Every.Odd)).toEqual([
      "a",
      "c",
      "d",
    ]);
    expect(everyOther(documents("abc", "de"), Every.Even)).toEqual(["b", "e"]);
  });

  it("picks a run of pages from either end", () => {
    const some = documents("abc", "de");
    expect(pagesBetween(some, "b", "d")).toEqual(["b", "c", "d"]);
    expect(pagesBetween(some, "d", "b")).toEqual(["b", "c", "d"]);
  });
});
