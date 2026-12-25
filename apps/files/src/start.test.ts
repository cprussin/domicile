import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { FileType, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { startAt } from "./start";

const files: Pick<Files, "stat"> = {
  stat: (path) =>
    Promise.resolve(
      path === "/gone"
        ? Err({ kind: SystemErrorKind.NotFound, message: "gone" })
        : Ok({
            fileType: path.endsWith(".jpg")
              ? FileType.File
              : FileType.Directory,
            modifiedMs: undefined,
            realPath: path,
            size: 1,
          }),
    ),
};

describe(startAt, () => {
  it("opens a folder, or a file's with it picked", async () => {
    expect(await startAt(files, "#/home/me/My%20%231")).toEqual({
      folder: "/home/me/My #1",
      pick: undefined,
    });
    expect(await startAt(files, "#/home/me/a.jpg")).toEqual({
      folder: "/home/me",
      pick: "/home/me/a.jpg",
    });
    expect(await startAt(files, "#/gone")).toEqual({
      folder: "/gone",
      pick: undefined,
    });
  });

  it("picks a folder in its own when asked to", async () => {
    expect(await startAt(files, "#/home/me/what%3Fpick?pick")).toEqual({
      folder: "/home/me",
      pick: "/home/me/what?pick",
    });
    expect(await startAt(files, "#/?pick")).toEqual({
      folder: "/",
      pick: undefined,
    });
  });

  it("takes a path that is not encoded as it is", async () => {
    expect(await startAt(files, "#/home/me/100% done")).toEqual({
      folder: "/home/me/100% done",
      pick: undefined,
    });
  });

  it("names none without a path", async () => {
    expect(await startAt(files, "")).toBeUndefined();
  });
});
