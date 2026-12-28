import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { arranger, localTime } from "./arrange";
import { fakeFolders } from "./fake-files";
import type { Move, Transfer, Transferred } from "./files-service";
import { troubleOf } from "./files-service";
import { nameOf } from "./place";

const NOW = new Date(2026, 11, 22, 21, 5, 9).getTime();

/** An arranger whose service does all it is asked, in `asked`. */
const arranging = (
  taken: readonly string[] = [],
  end?: Partial<Transferred>,
  refused?: SystemErrorKind,
) => {
  const asked: unknown[] = [];
  let started = false;
  const into = (folder: string, paths: readonly string[]): readonly Move[] =>
    paths.map((from) => ({ from, to: `${folder}/${nameOf(from)}` }));
  const making = (to: string) => ({
    cancel: () => undefined,
    done: Promise.resolve({
      failed: [],
      moved: [{ from: "/f/a", to }],
      replaced: [],
    }),
  });
  const arrange = arranger({
    clock: () => NOW,
    folders: fakeFolders({
      create: (path) => {
        asked.push(["create", path]);
        const kind = taken.includes(path)
          ? SystemErrorKind.AlreadyExists
          : refused;
        return Promise.resolve(
          kind === undefined ? Ok("created") : Err({ kind, message: "taken" }),
        );
      },
    }),
    service: {
      compress: (paths, name) => {
        asked.push(["compress", name, ...paths]);
        return making(`/f/${name}`);
      },
      extract: (path) => {
        asked.push(["extract", path]);
        return making("/f/a");
      },
      putBack: (paths) => {
        asked.push(["put back", ...paths]);
        return Promise.resolve({ failed: [], moved: into("/was", paths) });
      },
      rename: (path, name) => {
        asked.push(["rename", path, name]);
        return taken.includes(name)
          ? Promise.reject(new Error("no rename"))
          : Promise.resolve(`/f/${name}`);
      },
      save: (folder, { name }) => {
        asked.push(["save", folder, name]);
        return taken.includes(name)
          ? Promise.reject(new Error("no room"))
          : Promise.resolve(`${folder}/${name}`);
      },
      transfer: ({ clash, into: folder, paths, type }: Transfer) => {
        asked.push([
          type,
          ...(clash.type === "refuse" ? [] : [clash.type]),
          folder,
          ...paths,
        ]);
        const first = !started;
        started = true;
        return {
          cancel: () => undefined,
          done: Promise.resolve({
            failed: [],
            moved: into(folder, paths),
            replaced: [],
            ...(first ? end : {}),
          }),
        };
      },
      trash: (paths, at) => {
        asked.push(["trash", at, ...paths]);
        return Promise.resolve({ failed: [], moved: into("/trash", paths) });
      },
    },
  });
  /** What the undo of `done` asks. */
  const undone = async (undo: (() => Promise<unknown>) | undefined) => {
    asked.length = 0;
    await undo?.();
    return asked;
  };
  return { arrange, asked, undone };
};

const move = (paths: readonly string[], type: "copy" | "move" = "move") => ({
  clash: { type: "refuse" as const },
  into: "/g",
  paths,
  type,
});

describe(arranger, () => {
  it("says why it can't make a folder", async () => {
    const { arrange } = arranging(
      [],
      undefined,
      SystemErrorKind.PermissionDenied,
    );
    for (const name of [undefined, "b"]) {
      const why: unknown = await arrange
        .newFolder("/etc", name)
        .catch((error: unknown) => error);
      expect(troubleOf(why)).toBe("not_allowed");
    }
  });

  it("trashes at the local time, and undoes it by putting back", async () => {
    const { arrange, asked, undone } = arranging();
    const { paths, undo } = await arrange.trash(["/f/a"]);
    expect(asked).toEqual([["trash", "2026-12-22T21:05:09", "/f/a"]]);
    expect(paths).toEqual(["/trash/a"]);
    expect(await undone(undo)).toEqual([["put back", "/trash/a"]]);
  });

  it("undoes a zip, and what came out of one, by trashing it", async () => {
    const { arrange, asked, undone } = arranging();
    const zip = await arrange.compress(["/f/a"], "a.zip", () => undefined).done;
    expect(asked).toEqual([["compress", "a.zip", "/f/a"]]);
    expect(zip.paths).toEqual(["/f/a.zip"]);
    expect(await undone(zip.undo)).toEqual([
      ["trash", "2026-12-22T21:05:09", "/f/a.zip"],
    ]);
    const out = await arrange.extract("/f/a.zip", () => undefined).done;
    expect(asked).toEqual([
      ["trash", "2026-12-22T21:05:09", "/f/a.zip"],
      ["extract", "/f/a.zip"],
    ]);
    expect(await undone(out.undo)).toEqual([
      ["trash", "2026-12-22T21:05:09", "/f/a"],
    ]);
  });

  it("undoes a move folder by folder", async () => {
    const { arrange, undone } = arranging();
    const { undo } = await arrange.transfer(
      move(["/f/a", "/h/b", "/f/c"]),
      () => undefined,
    ).done;
    expect(await undone(undo)).toEqual([
      ["move", "/f", "/g/a", "/g/c"],
      ["move", "/h", "/g/b"],
    ]);
  });

  it("gives one that got a new name its old one, and brings back what it replaced", async () => {
    const { arrange, undone } = arranging([], {
      moved: [{ from: "/f/a", to: "/g/a (2)" }],
      replaced: [{ from: "/g/b", to: "/trash/b" }],
    });
    const { undo } = await arrange.transfer(move(["/f/a"]), () => undefined)
      .done;
    expect(await undone(undo)).toEqual([
      ["move", "keep_both", "/f", "/g/a (2)"],
      ["rename", "/f/a (2)", "a"],
      ["put back", "/trash/b"],
    ]);
  });

  it("gives one that kept its name no other", async () => {
    const { arrange, undone } = arranging([], {
      moved: [
        { from: "/f/a", to: "/g/a (2)" },
        { from: "/f/b", to: "/g/b" },
      ],
    });
    const { undo } = await arrange.transfer(
      move(["/f/a", "/f/b"]),
      () => undefined,
    ).done;
    expect(await undone(undo)).toEqual([
      ["move", "/f", "/g/b"],
      ["move", "keep_both", "/f", "/g/a (2)"],
      ["rename", "/f/a (2)", "a"],
    ]);
  });

  it("leaves the copy of one a move could not all delete", async () => {
    const failed = [{ path: "/f/a", trouble: "not_allowed" as const, why: "" }];
    const a = { from: "/f/a", to: "/g/a" };
    const b = { from: "/f/b", to: "/g/b" };
    const both = arranging([], {
      failed,
      moved: [a, b],
      replaced: [
        { from: "/g/a", to: "/trash/a" },
        { from: "/g/b", to: "/trash/b" },
      ],
    });
    const done = await both.arrange.transfer(
      move(["/f/a", "/f/b"]),
      () => undefined,
    ).done;
    expect(done.paths).toEqual(["/g/a", "/g/b"]);
    expect(await both.undone(done.undo)).toEqual([
      ["move", "/f", "/g/b"],
      ["put back", "/trash/b"],
    ]);

    const one = arranging([], { failed, moved: [a] });
    const { undo } = await one.arrange.transfer(move(["/f/a"]), () => undefined)
      .done;
    expect(undo).toBeUndefined();
  });

  it("brings back what was replaced by nothing", async () => {
    const failed = [{ path: "/f/a", trouble: "not_allowed" as const, why: "" }];
    for (const type of ["copy", "move"] as const) {
      const { arrange, undone } = arranging([], {
        failed,
        moved: [],
        replaced: [{ from: "/g/a", to: "/trash/a" }],
      });
      const { undo } = await arrange.transfer(
        move(["/f/a"], type),
        () => undefined,
      ).done;
      expect(await undone(undo)).toEqual([["put back", "/trash/a"]]);
    }
  });

  it("undoes a copy by trashing it", async () => {
    const { arrange, undone } = arranging();
    const { undo } = await arrange.transfer(
      move(["/f/a"], "copy"),
      () => undefined,
    ).done;
    expect(await undone(undo)).toEqual([
      ["trash", "2026-12-22T21:05:09", "/g/a"],
    ]);
  });

  it("has nothing to undo when nothing was done", async () => {
    const failed = [{ path: "/f/a", trouble: "taken" as const, why: "" }];
    const { arrange } = arranging([], { failed, moved: [] });
    expect(
      await arrange.transfer(move(["/f/a"]), () => undefined).done,
    ).toEqual({ failed, paths: [], undo: undefined });
  });

  it("renames many, each out of the next one's way, and undoes it", async () => {
    const { arrange, asked, undone } = arranging();
    const { paths, undo } = await arrange.renameAll([
      { name: "2", path: "/f/1" },
      { name: "3", path: "/f/2" },
      { name: "b", path: "/f/a" },
    ]);
    expect(paths).toEqual(["/f/3", "/f/2", "/f/b"]);
    expect(asked).toEqual([
      ["rename", "/f/2", "3"],
      ["rename", "/f/1", "2"],
      ["rename", "/f/a", "b"],
    ]);
    expect(await undone(undo)).toEqual([
      ["rename", "/f/b", "a"],
      ["rename", "/f/2", "1"],
      ["rename", "/f/3", "2"],
    ]);
  });

  it("undoes the rest of many renamed past one it can't", async () => {
    const { arrange, undone } = arranging(["a"]);
    const { undo } = await arrange.renameAll([
      { name: "2", path: "/f/1" },
      { name: "b", path: "/f/a" },
    ]);
    const failed: unknown[] = [];
    expect(
      await undone(async () => {
        failed.push(...((await undo?.()) ?? []));
      }),
    ).toEqual([
      ["rename", "/f/b", "a"],
      ["rename", "/f/2", "1"],
    ]);
    expect(failed).toMatchObject([{ path: "/f/b", trouble: "other" }]);
  });

  it("makes a folder with a name, unless something has it", async () => {
    const { arrange } = arranging(["/f/a"]);
    expect((await arrange.newFolder("/f", "b")).paths).toEqual(["/f/b"]);
    await expect(arrange.newFolder("/f", "a")).rejects.toThrow("taken");
  });

  it("renames, and undoes it", async () => {
    const { arrange, undone } = arranging();
    const { paths, undo } = await arrange.rename("/f/a", "b");
    expect(paths).toEqual(["/f/b"]);
    expect(await undone(undo)).toEqual([["rename", "/f/b", "a"]]);
  });

  it("saves files from another app, tells of those it could not, and undoes it", async () => {
    const { arrange, undone } = arranging(["b"]);
    const { failed, paths, undo } = await arrange.save(
      [new File([], "a"), new File([], "b")],
      "/f",
    );
    expect(paths).toEqual(["/f/a"]);
    expect(failed).toMatchObject([{ path: "/f/b", trouble: "other" }]);
    expect(await undone(undo)).toEqual([
      ["trash", "2026-12-22T21:05:09", "/f/a"],
    ]);
  });

  it("makes a folder with a free name", async () => {
    const { arrange, undone } = arranging(["/f/New folder"]);
    const { paths, undo } = await arrange.newFolder("/f");
    expect(paths).toEqual(["/f/New folder (2)"]);
    expect(await undone(undo)).toEqual([
      ["trash", "2026-12-22T21:05:09", "/f/New folder (2)"],
    ]);
  });
});

describe(localTime, () => {
  it("is the user's clock, with no zone", () => {
    expect(localTime(NOW)).toBe("2026-12-22T21:05:09");
  });
});
