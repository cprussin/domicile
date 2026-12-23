import { describe, expect, it } from "bun:test";
import { settled, started } from "@domicile-desktop/app-host-client/fake";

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
      kept: service.keepThumbnail("/a", "iVBO"),
    }));
    expect(hosts[0]?.sent).toEqual([
      { id: 1, path: "/a", type: "thumbnail" },
      { id: 2, path: "/a", picture: "iVBO", type: "keep_thumbnail" },
    ]);
    hosts[0]?.answer({ id: 1, picture: null, type: "thumbnail" });
    hosts[0]?.answer({ id: 2, type: "thumbnail_kept" });
    expect(await asked.found).toBeUndefined();
    await asked.kept;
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
