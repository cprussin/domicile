import { describe, expect, it } from "bun:test";

import { EntryKind } from "./entry";
import { fakeService, item } from "./fake-files";
import { loadPlace } from "./load-place";
import { Place } from "./place";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1000 * DAY;
const PLACES = { home: "/home/me", userFolders: ["/home/me/Docs"] };

describe(loadPlace, () => {
  it("lists a folder, and watches it", async () => {
    const service = fakeService({
      "/f": [item("a.txt"), item("b", { kind: "folder" })],
    });
    const held = await loadPlace(service, Place.Folder("/f"), PLACES, NOW);
    expect(held.entries.map(({ kind, path }) => [path, kind])).toEqual([
      ["/f/a.txt", EntryKind.File],
      ["/f/b", EntryKind.Folder],
    ]);
    expect(held.folders).toEqual(["/f"]);
  });

  it("lists the trash, and watches where it is kept", async () => {
    const service = fakeService(
      {},
      {
        folders: ["/trash/files"],
        items: [
          {
            deleted: undefined,
            item: item("a.txt"),
            path: "/trash/files/a.txt",
            was: "/home/me/a.txt",
          },
        ],
      },
    );
    const held = await loadPlace(service, Place.Trash(), PLACES, NOW);
    expect(held.entries.map(({ was }) => was)).toEqual(["/home/me/a.txt"]);
    expect(held.folders).toEqual(["/trash/files"]);
  });

  it("finds recent files in the user's folders and loose in the home, newest first", async () => {
    const service = fakeService({
      "/home/me": [
        item("loose.txt", { modified_ms: NOW - 2 * DAY }),
        item("old.txt", { modified_ms: NOW - 90 * DAY }),
        item(".profile", { modified_ms: NOW }),
        item("Docs", { kind: "folder", modified_ms: NOW }),
      ],
      "/home/me/Docs": [
        item("new.txt", { modified_ms: NOW - DAY }),
        item("older.txt", { modified_ms: NOW - 3 * DAY }),
        item("Letters", { kind: "folder", modified_ms: NOW }),
      ],
    });
    const held = await loadPlace(service, Place.Recent(), PLACES, NOW);
    expect(held.entries.map(({ name }) => name)).toEqual([
      "new.txt",
      "loose.txt",
      "older.txt",
    ]);
    expect(held.folders).toEqual(["/home/me", "/home/me/Docs"]);
  });
});
