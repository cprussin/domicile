import { describe, expect, test } from "bun:test";
import { gzipSync } from "node:zlib";

import { Err, Ok } from "@cprussin/option-result";

import { pax, shellEntries, tar, tarball } from "./fixtures/harbor";
import { packageFiles } from "./package-files";

const names = (bytes: Uint8Array) =>
  packageFiles(bytes).map((files) => [...files.keys()]);

describe("packageFiles", () => {
  test("reads the files npm would unpack, without their first folder", () => {
    expect(names(tarball(shellEntries())).unwrapOr([])).toEqual([
      "package.json",
      "dist/shell.js",
    ]);
  });

  test("reads a file's text", () => {
    const files = packageFiles(
      tarball([{ body: "hello", path: "package/a.txt" }]),
    ).unwrapOr(new Map());
    expect(new TextDecoder().decode(files.get("a.txt"))).toBe("hello");
  });

  test("passes over folders", () => {
    expect(
      names(
        tarball([
          { kind: "5", path: "package/dist/" },
          { path: "package/dist/a.js" },
        ]),
      ).unwrapOr([]),
    ).toEqual(["dist/a.js"]);
  });

  test("takes a long name from the header before it", () => {
    const long = `${"a".repeat(120)}é.js`;
    // As `npm pack` writes it.
    const header = pax(
      ["path", `package/${long}`],
      ["mtime", "499162500"],
      ["size", "5"],
    );
    expect(
      names(tarball([header, { body: "hello", path: "package/aaa" }])),
    ).toEqual(Ok([long]));
  });

  // Two readers that disagree about which package.json counts would let a
  // package show one list of permissions here and run with another.
  test.each([
    [
      "the same file twice",
      [...shellEntries(), { path: "package/package.json" }],
    ],
    [
      "the same file under another first folder",
      [...shellEntries(), { path: "other/package.json" }],
    ],
    ["a path with ..", [{ path: "package/dist/../package.json" }]],
    ["a path with .", [{ path: "package/./package.json" }]],
    ["an absolute path", [{ path: "/package.json" }]],
    ["a link", [{ kind: "2", path: "package/package.json" }]],
    [
      "a folder that a reader of its format passes over",
      [
        ...shellEntries(),
        { folder: "x", format: "ustar  \0", path: "package/package.json" },
      ],
    ],
    [
      "a folder in an archive of no format",
      [...shellEntries(), { folder: "x", format: "", path: "package/a" }],
    ],
    [
      "a path with a zero byte",
      [
        pax(["path", `package/${"a".repeat(80)}\0.js`]),
        { path: "package/aaa" },
      ],
    ],
    ["a header this can't read", [{ kind: "g", path: "package/x" }]],
    [
      "a header that sets more than a name",
      [
        pax(["path", "package/a"], ["linkpath", "package/b"]),
        { path: "package/a" },
      ],
    ],
    [
      "a header with two names",
      [
        pax(["path", "package/a"], ["path", "package/b"]),
        { path: "package/a" },
      ],
    ],
    [
      "a header with another size than its file's",
      [pax(["path", "package/a"], ["size", "9"]), { path: "package/a" }],
    ],
  ])("refuses %s", (_name, entries) => {
    expect(names(tarball(entries)).isErr()).toBe(true);
  });

  test("refuses files after the end", () => {
    expect(
      names(
        gzipSync(Buffer.concat([tar(shellEntries()), tar(shellEntries())])),
      ),
    ).toEqual(Err("has files after the end of its archive"));
  });

  test("refuses a header whose checksum is wrong", () => {
    const bytes = tar(shellEntries());
    bytes.write("X", 0);
    expect(names(gzipSync(bytes))).toEqual(
      Err("has a damaged file in its archive"),
    );
  });

  test("refuses what isn't an archive", () => {
    expect(names(Buffer.from("not gzip"))).toEqual(
      Err("isn't an archive npm could unpack"),
    );
  });

  test("refuses an archive that ends inside a file", () => {
    expect(names(gzipSync(tar(shellEntries()).subarray(0, 600)))).toEqual(
      Err("has a damaged file in its archive"),
    );
  });

  test("refuses one that unpacks to more than its limit", () => {
    expect(packageFiles(tarball(shellEntries()), { maxBytes: 1000 })).toEqual(
      Err("isn't an archive npm could unpack"),
    );
  });
});
