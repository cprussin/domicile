import { describe, expect, it } from "bun:test";

import {
  lockedPackages,
  Origin,
  originOf,
  packageChanges,
  shellVersion,
} from "./lockfile";

const lock = (packages: Record<string, string>): string =>
  `{
    "lockfileVersion": 2,
    "packages": {
      ${Object.entries(packages)
        .map(
          ([key, resolved]) =>
            `${JSON.stringify(key)}: [${JSON.stringify(resolved)}, "", {}, "sha512-x"],`,
        )
        .join("\n\n")}
    },
  }`;

describe("shellVersion", () => {
  it("is the version npm has", () => {
    expect(shellVersion(lock({ "@me/oak": "@me/oak@2.3.1" }), "@me/oak")).toBe(
      "2.3.1",
    );
  });

  it("is the start of a repository's commit", () => {
    expect(
      shellVersion(lock({ oak: "oak@github:me/oak#3b90d14f00dfeed" }), "oak"),
    ).toBe("3b90d14");
  });

  it("throws for a package the lockfile lacks", () => {
    expect(() => shellVersion(lock({}), "oak")).toThrow("oak");
  });
});

describe("packageChanges", () => {
  it("is each package added, removed or at another version, but not the shell", () => {
    const before = lockedPackages(
      lock({
        gone: "gone@1.0.0",
        oak: "oak@1.0.0",
        preact: "preact@10.29.1",
        same: "same@1.0.0",
      }),
    );
    const after = lockedPackages(
      lock({
        "chart-lite": "chart-lite@1.6.2",
        oak: "oak@2.0.0",
        preact: "preact@10.29.4",
        same: "same@1.0.0",
      }),
    );
    expect(packageChanges("oak", before, after)).toEqual([
      { from: [], name: "chart-lite", to: ["1.6.2"] },
      { from: ["1.0.0"], name: "gone", to: [] },
      { from: ["10.29.1"], name: "preact", to: ["10.29.4"] },
    ]);
  });

  it("covers every version of a package installed more than once", () => {
    const before = lockedPackages(lock({ ms: "ms@2.0.0" }));
    const after = lockedPackages(
      lock({ "debug/ms": "ms@3.0.0", ms: "ms@2.0.0" }),
    );
    expect(packageChanges("oak", before, after)).toEqual([
      { from: ["2.0.0"], name: "ms", to: ["2.0.0", "3.0.0"] },
    ]);
  });
});

describe("where a shell came from", () => {
  const lockOf = (entry: readonly unknown[]): string =>
    JSON.stringify({ packages: { "@oak/shell": entry } });

  it("is npm, with the hash of its files", () => {
    expect(
      originOf(
        lockOf(["@oak/shell@1.0.0", "", {}, "sha512-q80="]),
        "@oak/shell",
      ),
    ).toEqual(
      Origin.Npm({ name: "@oak/shell", sha512: "abcd", version: "1.0.0" }),
    );
  });

  it("is npm without a hash for a package too old to have a strong one", () => {
    expect(
      originOf(lockOf(["@oak/shell@1.0.0", "", {}, "sha1-q80="]), "@oak/shell"),
    ).toEqual(
      Origin.Npm({ name: "@oak/shell", sha512: undefined, version: "1.0.0" }),
    );
  });

  it("is another registry when the lockfile names one", () => {
    expect(
      originOf(
        lockOf([
          "@oak/shell@1.0.0",
          "https://npm.example.com/oak.tgz",
          {},
          "sha512-q80=",
        ]),
        "@oak/shell",
      ),
    ).toEqual(Origin.OtherRegistry());
  });

  it("is an address for one from GitHub or a file", () => {
    expect(
      originOf(
        lockOf([
          "@oak/shell@github:oak/shell#1a2b3c4",
          {},
          "oak-shell-1a2b3c4",
        ]),
        "@oak/shell",
      ),
    ).toEqual(Origin.Address());
    expect(
      originOf(lockOf(["@oak/shell@./shell.tgz", {}]), "@oak/shell"),
    ).toEqual(Origin.Address());
  });
});
