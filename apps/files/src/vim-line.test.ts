import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";

import {
  completionsOf,
  foundIn,
  globbedIn,
  Line,
  pathOf,
  readLine,
  renamesOf,
} from "./vim-line";

const FILES = { at: 2, count: 10 };

const line = (text: string) => readLine(text, FILES);

describe(readLine, () => {
  it("reads a command, its short name, and what follows it", () => {
    expect(line("mkdir New  things ")).toEqual(
      Ok({
        given: "New  things",
        line: Line.MakeFolder,
        range: undefined,
        sure: false,
      }),
    );
    expect(line(" u")).toEqual(
      Ok({ given: "", line: Line.Undo, range: undefined, sure: false }),
    );
    expect(line("trash!").map(({ sure }) => sure)).toEqual(Ok(true));
  });

  it("reads which files it is for", () => {
    const range = (text: string) =>
      line(text).map(({ range }) => ({ from: range?.from, to: range?.to }));
    expect(range("%y")).toEqual(Ok({ from: 0, to: 9 }));
    expect(range("2,4y")).toEqual(Ok({ from: 1, to: 3 }));
    expect(range("4,2 y")).toEqual(Ok({ from: 1, to: 3 }));
    expect(range(".,$y")).toEqual(Ok({ from: 2, to: 9 }));
    expect(range(".,+2y")).toEqual(Ok({ from: 2, to: 4 }));
    expect(range("5,99y")).toEqual(Ok({ from: 4, to: 9 }));
    expect(range("y")).toEqual(Ok({ from: undefined, to: undefined }));
  });

  it("goes to a file by its number alone", () => {
    expect(line("7").map((read) => [read.line, read.range?.to])).toEqual(
      Ok([Line.Go, 6]),
    );
  });

  it("says what it can't read", () => {
    expect(line("frobnicate it")).toEqual(
      Err("There's no command called frobnicate"),
    );
    expect(line("2,y")).toEqual(Err("There's no command called 2,y"));
    expect(line("mkdir")).toEqual(Err("mkdir needs a name after it"));
  });
});

describe(renamesOf, () => {
  const names = ["IMG_1.jpg", "IMG_22.jpg", "notes.txt"];

  it("replaces the first match in each name, or every one with g", () => {
    expect(renamesOf("/IMG_/Alps /", names)).toEqual(
      Ok([
        [0, "Alps 1.jpg"],
        [1, "Alps 22.jpg"],
      ]),
    );
    expect(renamesOf("/2/3/g", names)).toEqual(Ok([[1, "IMG_33.jpg"]]));
    expect(renamesOf("/T//gi", names)).toEqual(Ok([[2, "noes.x"]]));
  });

  it("puts groups and the whole match in the new name", () => {
    expect(renamesOf(String.raw`#IMG_(\d+)#\1-&#`, names)).toEqual(
      Ok([
        [0, "1-IMG_1.jpg"],
        [1, "22-IMG_22.jpg"],
      ]),
    );
    expect(renamesOf(String.raw`/\./\/$1/`, ["a.b"])).toEqual(
      Err("A name can't have / in it"),
    );
    expect(renamesOf(String.raw`/a/\&$1/`, ["a"])).toEqual(Ok([[0, "&$1"]]));
    // A group there is none of is empty, as in vim.
    expect(renamesOf(String.raw`/b(c)(d)?/\1\2\3x/`, ["abc"])).toEqual(
      Ok([[0, "acx"]]),
    );
  });

  it("takes an emoji as one letter, and never leaves half of one", () => {
    expect(renamesOf("/^./x/", ["🐈.jpg"])).toEqual(Ok([[0, "x.jpg"]]));
    // A pattern only the older kind takes, whose letters are half an emoji.
    expect(renamesOf(String.raw`/\-|^./x/`, ["🐈.jpg"])).toEqual(
      Err("That would split a letter"),
    );
    expect(renamesOf(String.raw`/\-/_/`, ["a-b"])).toEqual(Ok([[0, "a_b"]]));
  });

  it("says what it can't do", () => {
    expect(renamesOf("", names)).toEqual(Err("Try s/old/new/"));
    expect(renamesOf("/(/x/", names)).toEqual(Err("( isn't a pattern"));
    expect(renamesOf("/a/x/q", names)).toEqual(Err("Try s/old/new/"));
    expect(renamesOf("/zebra/x/", names)).toEqual(Err("No name has zebra"));
  });
});

describe(foundIn, () => {
  it("ignores case until a capital is typed", () => {
    expect(foundIn(["Notes", "keynote", "cat"], "note")).toEqual([0, 1]);
    expect(foundIn(["Notes", "keynote", "cat"], "Note")).toEqual([0]);
    expect(foundIn(["Notes"], "")).toEqual([]);
  });
});

describe(globbedIn, () => {
  it("matches whole names", () => {
    const names = ["a.jpg", "b.JPG", "c.jpeg", "a.jpg.txt"];
    expect(globbedIn(names, "*.jpg")).toEqual([0, 1]);
    expect(globbedIn(names, "?.jp*g")).toEqual([0, 1, 2]);
  });
});

describe(pathOf, () => {
  const at = { folder: "/home/me/Pictures", home: "/home/me" };

  it("starts at the folder shown, the home or the root", () => {
    expect(pathOf("alps/../lakes/", at)).toBe("/home/me/Pictures/lakes");
    expect(pathOf("..", at)).toBe("/home/me");
    expect(pathOf("~", at)).toBe("/home/me");
    expect(pathOf("~/Music", at)).toBe("/home/me/Music");
    expect(pathOf("/usr//bin/.", at)).toBe("/usr/bin");
    expect(pathOf("/../..", at)).toBe("/");
    expect(pathOf("~backup", at)).toBe("/home/me/Pictures/~backup");
  });
});

describe(completionsOf, () => {
  const folders: Record<string, { folder: boolean; name: string }[]> = {
    "/home/me": [
      { folder: true, name: "Music" },
      { folder: true, name: "My things" },
      { folder: false, name: "mythology.txt" },
      { folder: true, name: ".mozilla" },
    ],
    "/home/me/Music": [{ folder: true, name: "Bach" }],
  };
  const options = {
    at: { folder: "/home/me", home: "/home/me" },
    list: (folder: string) => Promise.resolve(folders[folder] ?? []),
  };
  const of = (text: string) => completionsOf(text, options);

  it("completes commands and what they take", async () => {
    expect(await of("so")).toEqual(["sort"]);
    expect(await of("sort n")).toEqual(["sort name", "sort newest"]);
    expect(await of("mkdir a")).toEqual([]);
    expect(await of("%tr")).toEqual(["%trash"]);
  });

  it("completes folders, and files where one is taken", async () => {
    expect(await of("cd m")).toEqual(["cd Music/", "cd My things/"]);
    expect(await of("open my")).toEqual([
      "open My things/",
      "open mythology.txt",
    ]);
    expect(await of("cd ~/Music/")).toEqual(["cd ~/Music/Bach/"]);
    expect(await of("cd .m")).toEqual(["cd .mozilla/"]);
    expect(await of("cd nowhere/x")).toEqual([]);
  });
});
