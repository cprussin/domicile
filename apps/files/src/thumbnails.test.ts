import { describe, expect, it, mock } from "bun:test";

import type { Entry } from "./entry";
import { EntryKind, entryOf } from "./entry";
import { fakeContents, item } from "./fake-files";
import { Thumbnail, ThumbnailKind, thumbnailsFrom } from "./thumbnails";

const entry = (name: string, more: Partial<Entry> = {}): Entry => ({
  ...entryOf(`/${name}`, item(name)),
  ...more,
});

const PICTURE = Thumbnail.Picture("data:image/png;base64,small");

const making = (contents: Parameters<typeof fakeContents>[0]) => {
  const kept = new Map<string, string>();
  const draw = mock(
    (_file: Blob): Promise<string | undefined> => Promise.resolve("small"),
  );
  const thumbnails = thumbnailsFrom({
    draw,
    files: fakeContents(contents),
    service: {
      keepThumbnail: (path, picture) => {
        kept.set(path, picture);
        return Promise.resolve();
      },
      thumbnail: (path) => Promise.resolve(kept.get(path)),
    },
  });
  return { draw, kept, thumbnails };
};

describe(thumbnailsFrom, () => {
  it("draws a picture small once, and keeps it", async () => {
    const { draw, kept, thumbnails } = making({ "/a.jpg": "large" });
    expect(await thumbnails.of(entry("a.jpg"))).toEqual(PICTURE);
    expect(await thumbnails.of(entry("a.jpg"))).toEqual(PICTURE);
    expect(kept.get("/a.jpg")).toBe("small");
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("makes another once the file changes", async () => {
    const { draw, kept, thumbnails } = making({ "/a.png": "large" });
    await thumbnails.of(entry("a.png", { changed: 1 }));
    kept.clear();
    await thumbnails.of(entry("a.png", { changed: 2 }));
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it("gives a video to take a frame of, then shows the frame", async () => {
    const { kept, thumbnails } = making({ "/a.webm": "moving" });
    const video = await thumbnails.of(entry("a.webm"));
    expect(video?.kind).toBe(ThumbnailKind.Video);
    expect(await thumbnails.keep(entry("a.webm"), "small")).toEqual(PICTURE);
    expect(await thumbnails.of(entry("a.webm"))).toEqual(PICTURE);
    expect(kept.get("/a.webm")).toBe("small");
  });

  it("takes one kept before, unread", async () => {
    const { draw, kept, thumbnails } = making({});
    kept.set("/a.mp4", "small");
    expect(await thumbnails.of(entry("a.mp4"))).toEqual(PICTURE);
    expect(draw).not.toHaveBeenCalled();
  });

  it("shows the icon of what can't be drawn", async () => {
    const { draw, kept, thumbnails } = making({ "/a.heic": "odd" });
    draw.mockImplementation(() => Promise.resolve(undefined));
    expect(await thumbnails.of(entry("a.heic"))).toBeUndefined();
    expect(kept.size).toBe(0);
    for (const plain of [
      entry("a.jpg", { size: 1e9 }),
      entry("a.zip"),
      entry("a", { kind: EntryKind.Folder }),
    ]) {
      expect(await thumbnails.of(plain)).toBeUndefined();
    }
  });

  it("shows an SVG as it is, unless it is large", async () => {
    const { draw, thumbnails } = making({ "/a.svg": "<svg/>" });
    expect(await thumbnails.of(entry("a.svg"))).toEqual(
      Thumbnail.Picture("data:image/svg+xml,%3Csvg%2F%3E"),
    );
    expect(
      await thumbnails.of(entry("a.svg", { changed: 1, size: 1e7 })),
    ).toBeUndefined();
    expect(draw).not.toHaveBeenCalled();
  });

  it("shows the start of a text as a page", async () => {
    const { thumbnails } = making({ "/a.md": "# Lake", "/b.md": "\n" });
    expect(await thumbnails.of(entry("a.md"))).toEqual(
      Thumbnail.Page("# Lake"),
    );
    expect(await thumbnails.of(entry("b.md"))).toBeUndefined();
  });

  it("makes a few at a time", async () => {
    const names = Array.from({ length: 9 }, (_, at) => `${at}.png`);
    const { draw, thumbnails } = making(
      Object.fromEntries(names.map((name) => [`/${name}`, "large"])),
    );
    let now = 0;
    let most = 0;
    draw.mockImplementation(async () => {
      now += 1;
      most = Math.max(most, now);
      await Bun.sleep(1);
      now -= 1;
      return "small";
    });
    expect(
      await Promise.all(names.map((name) => thumbnails.of(entry(name)))),
    ).toEqual(names.map(() => PICTURE));
    expect(most).toBe(4);
  });
});
