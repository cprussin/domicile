import { describe, expect, it } from "bun:test";

import type { Entry } from "./entry";
import { EntryKind, entryOf } from "./entry";
import { fakeContents, item } from "./fake-files";
import type { Inside } from "./inside";
import { InsideKind, readInside } from "./inside";

const entry = (name: string, more: Partial<Entry> = {}): Entry => ({
  ...entryOf(`/${name}`, item(name)),
  ...more,
});

const inside = (
  file: Entry,
  contents: Uint8Array | string,
): Promise<Inside | undefined> =>
  readInside(
    fakeContents({ [file.path]: contents }),
    file,
    new AbortController().signal,
  );

describe("readInside", () => {
  it("reads pictures, videos and PDFs whole", async () => {
    for (const [name, kind, type] of [
      ["a.jpg", InsideKind.Picture, ""],
      ["a.SVG", InsideKind.Picture, "image/svg+xml"],
      ["a.webm", InsideKind.Video, ""],
      ["a.pdf", InsideKind.Pdf, "application/pdf"],
    ] as const) {
      const read = await inside(entry(name), "contents");
      expect(read?.kind).toBe(kind);
      if (read !== undefined && "file" in read) {
        expect(read.file.type).toBe(type);
        expect(await read.file.text()).toBe("contents");
      }
    }
  });

  it("shows a text by its contents, whatever its name, and says when it goes on", async () => {
    expect(await inside(entry("Makefile"), "all:\n")).toMatchObject({
      cut: false,
      kind: InsideKind.Text,
      text: "all:\n",
    });
    const text = new Uint8Array(70_000).fill(0x61);
    const long = await inside(entry("a.log", { size: text.length }), text);
    expect(long).toMatchObject({ cut: true, kind: InsideKind.Text });
  });

  it("knows a sound by its contents", async () => {
    // An MPEG frame.
    const read = await inside(
      entry("a"),
      new Uint8Array([0xff, 0xfb, 0x90, 0]),
    );
    expect(read?.kind).toBe(InsideKind.Sound);
  });

  it("shows nothing of a folder, an archive or other bytes", async () => {
    for (const [file, contents] of [
      [entry("a", { kind: EntryKind.Folder }), ""],
      [entry("a.zip"), "PK"],
      [entry("a.bin"), new Uint8Array([0, 1])],
    ] as const) {
      expect(await inside(file, contents)).toEqual({
        kind: InsideKind.Nothing,
      });
    }
  });

  it("does not read what is too big", async () => {
    expect(await inside(entry("a.jpg", { size: 2e9 }), "")).toEqual({
      kind: InsideKind.TooBig,
    });
  });
});
