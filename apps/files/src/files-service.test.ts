import { describe, expect, it } from "bun:test";
import { settled, started } from "@domicile-desktop/app-host-client/fake";
import { waitFor } from "@testing-library/react";

import type { FilesService } from "./files-service";
import { spawnedFilesService, troubleOf } from "./files-service";

const asking = <T>(ask: (service: FilesService) => T) =>
  started(spawnedFilesService, ask);

const ITEM = {
  kind: "file",
  link: false,
  modified_ms: 5,
  name: "a.txt",
  size: 3,
};

describe(spawnedFilesService, () => {
  it("lists a folder", async () => {
    const { asked, hosts } = await asking((service) => service.list("/f"));
    expect(hosts[0]?.sent).toEqual([{ folder: "/f", id: 1, type: "list" }]);
    hosts[0]?.answer({ id: 1, items: [ITEM], type: "listing", unnamed: 2 });
    expect(await asked).toMatchObject({ items: [ITEM], unnamed: 2 });
  });

  it("gives a search's finds as they come, and none of another's", async () => {
    const found: unknown[] = [];
    const { asked, hosts } = await asking((service) =>
      service.search("/f", { endings: [], text: "a" }, (hits) =>
        found.push(...hits),
      ),
    );
    const hit = { item: ITEM, line: undefined, path: "/f/a.txt" };
    hosts[0]?.answer({ hits: [hit], search: 1, type: "found" });
    hosts[0]?.answer({ hits: [hit], search: 9, type: "found" });
    asked.cancel();
    await settled();
    expect(hosts[0]?.sent[1]).toEqual({ id: 2, request: 1, type: "cancel" });
    hosts[0]?.answer({ id: 2, type: "canceled" });
    hosts[0]?.answer({ all: false, id: 1, type: "searched" });
    expect(await asked.done).toBe(false);
    expect(found).toEqual([hit]);
  });

  it("moves, telling how far it is", async () => {
    const heard: unknown[] = [];
    const { asked, hosts } = await asking((service) =>
      service.transfer(
        {
          clash: { type: "refuse" },
          into: "/g",
          paths: ["/f/a"],
          type: "move",
        },
        (done, total) => heard.push([done, total]),
      ),
    );
    expect(hosts[0]?.sent).toEqual([
      {
        clash: { type: "refuse" },
        id: 1,
        into: "/g",
        paths: ["/f/a"],
        type: "move",
      },
    ]);
    hosts[0]?.answer({ done: 5, total: 10, transfer: 1, type: "progress" });
    hosts[0]?.answer({ done: 5, total: 10, transfer: 9, type: "progress" });
    const end = {
      failed: [],
      moved: [{ from: "/f/a", to: "/g/a" }],
      replaced: [],
    };
    hosts[0]?.answer({ ...end, id: 1, type: "transferred" });
    expect(await asked.done).toMatchObject(end);
    expect(heard).toEqual([[5, 10]]);
  });

  it("makes and unpacks zips, telling how far it is", async () => {
    const heard: unknown[] = [];
    const { asked, hosts } = await asking((service) => ({
      made: service.compress(["/f/a"], "a.zip", (...far) => heard.push(far)),
      unpacked: service.extract("/f/b.zip", () => undefined),
    }));
    expect(hosts[0]?.sent).toEqual([
      { id: 1, name: "a.zip", paths: ["/f/a"], type: "compress" },
      { id: 2, path: "/f/b.zip", type: "extract" },
    ]);
    hosts[0]?.answer({ done: 5, total: 10, transfer: 1, type: "progress" });
    const end = { failed: [], moved: [], replaced: [], type: "transferred" };
    hosts[0]?.answer({ ...end, id: 1 });
    hosts[0]?.answer({ ...end, id: 2 });
    await asked.made.done;
    await asked.unpacked.done;
    expect(heard).toEqual([[5, 10]]);
  });

  it("renames, trashes, puts back and deletes", async () => {
    const { asked, hosts } = await asking((service) => ({
      back: service.putBack(["/t/a"]),
      gone: service.delete(["/a"]),
      renamed: service.rename("/a", "b"),
      trashed: service.trash(["/a"], "2026-12-22T21:30:00"),
    }));
    expect(hosts[0]?.sent).toEqual([
      { id: 1, paths: ["/t/a"], type: "put_back" },
      { id: 2, paths: ["/a"], type: "delete" },
      { id: 3, name: "b", path: "/a", type: "rename" },
      { at: "2026-12-22T21:30:00", id: 4, paths: ["/a"], type: "trash" },
    ]);
    const failed = [{ path: "/a", trouble: "in_use", why: "held" }];
    hosts[0]?.answer({ failed: [], id: 1, moved: [], type: "moved" });
    hosts[0]?.answer({ failed, id: 2, type: "deleted" });
    hosts[0]?.answer({ id: 3, path: "/b", type: "renamed" });
    hosts[0]?.answer({ failed: [], id: 4, moved: [], type: "moved" });
    expect(await asked.back).toMatchObject({ failed: [], moved: [] });
    expect(await asked.gone).toMatchObject(failed);
    expect(await asked.renamed).toBe("/b");
    expect(await asked.trashed).toMatchObject({ failed: [], moved: [] });
  });

  it("tells the apps that open a file", async () => {
    const { asked, hosts } = await asking((service) => service.openers("/a"));
    expect(hosts[0]?.sent).toEqual([{ id: 1, path: "/a", type: "openers" }]);
    const apps = [{ id: "viewer.desktop", name: "Viewer" }];
    hosts[0]?.answer({ apps, id: 1, known: true, type: "openers" });
    expect(await asked).toMatchObject({ apps, known: true });
  });

  it("finds and keeps thumbnails", async () => {
    const { asked, hosts } = await asking((service) => ({
      found: service.thumbnail("/a"),
      kept: service.keepThumbnail("/a", "iVBO", 7),
    }));
    expect(hosts[0]?.sent).toEqual([
      { id: 1, path: "/a", type: "thumbnail" },
      {
        changed: 7,
        id: 2,
        path: "/a",
        picture: "iVBO",
        type: "keep_thumbnail",
      },
    ]);
    hosts[0]?.answer({ changed: 7, id: 1, picture: null, type: "thumbnail" });
    hosts[0]?.answer({ id: 2, type: "thumbnail_kept" });
    expect(await asked.found).toEqual({ changed: 7, picture: undefined });
    await asked.kept;
  });

  it("saves a large file in parts", async () => {
    const part = 8 * 1024 * 1024;
    const file = new File([new Uint8Array(part), "end"], "a.png");
    const { asked, hosts } = await asking((service) =>
      service.save("/f", file),
    );
    await waitFor(() => {
      expect(hosts[0]?.sent).toHaveLength(1);
    });
    expect(hosts[0]?.sent[0]).toMatchObject({
      into: "/f",
      more: true,
      name: "a.png",
      type: "save",
    });
    hosts[0]?.answer({ id: 1, path: "/f/.half", type: "saved" });
    await waitFor(() => {
      expect(hosts[0]?.sent).toHaveLength(2);
    });
    expect(hosts[0]?.sent[1]).toEqual({
      contents: "ZW5k",
      id: 2,
      path: "/f/.half",
      type: "append",
    });
    hosts[0]?.answer({ id: 2, type: "appended" });
    await waitFor(() => {
      expect(hosts[0]?.sent).toHaveLength(3);
    });
    expect(hosts[0]?.sent[2]).toEqual({
      id: 3,
      name: "a.png",
      path: "/f/.half",
      type: "keep",
    });
    hosts[0]?.answer({ id: 3, path: "/f/a (2).png", type: "saved" });
    expect(await asked).toBe("/f/a (2).png");
  });

  it("deletes the half of a file it could not save the rest of", async () => {
    const file = new File([new Uint8Array(8 * 1024 * 1024 + 1)], "a.png");
    const { asked, hosts } = await asking((service) =>
      service.save("/f", file),
    );
    const sent = async (count: number) => {
      await waitFor(() => {
        expect(hosts[0]?.sent).toHaveLength(count);
      });
    };
    await sent(1);
    hosts[0]?.answer({ id: 1, path: "/f/a.png", type: "saved" });
    await sent(2);
    hosts[0]?.answer({ id: 2, trouble: "no_room", type: "refused", why: "" });
    await sent(3);
    expect(hosts[0]?.sent[2]).toEqual({
      id: 3,
      paths: ["/f/a.png"],
      type: "delete",
    });
    hosts[0]?.answer({ failed: [], id: 3, type: "deleted" });
    const error: unknown = await asked.catch((cause: unknown) => cause);
    expect(troubleOf(error)).toBe("no_room");
  });

  it("says why it was refused", async () => {
    const { asked, hosts } = await asking((service) => service.list("/f"));
    hosts[0]?.answer({
      id: 1,
      trouble: "not_allowed",
      type: "refused",
      why: "EACCES",
    });
    const error: unknown = await asked.catch((cause: unknown) => cause);
    expect(troubleOf(error)).toBe("not_allowed");
    expect(troubleOf(new Error("it ended"))).toBeUndefined();
  });
});
