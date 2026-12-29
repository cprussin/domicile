import { describe, expect, test } from "bun:test";

import { checkShell } from "./check-shell";
import type { Version } from "./fixtures/harbor";
import {
  fakeRegistry,
  REPOSITORY,
  shellEntries,
  tarball,
} from "./fixtures/harbor";
import type { Listing } from "./listing";

const harbor: Listing = {
  about: "A dock on the left and a calm view.",
  layouts: ["floating"],
  name: "Harbor",
  package: "harbor-shell",
  permissions: ["apps", "sound"],
  read: "2.4.0",
  repository: REPOSITORY,
};

const check = (
  versions: Record<string, Version>,
  { latest, listing }: { latest?: string; listing?: Partial<Listing> } = {},
) => checkShell({ ...harbor, ...listing }, fakeRegistry(versions, latest));

/** Why the only version, 2.4.0, isn't shown. */
const refusal = async (version: Version) =>
  (await check({ "2.4.0": version })).held?.why;

describe("checkShell", () => {
  test("shows a version that passes, as its package describes it", async () => {
    const { held, version } = await check({ "2.4.0": {} });
    expect(held).toBeUndefined();
    expect(version).toMatchObject({
      commit: "c0ffee".padEnd(40, "0"),
      license: "MIT",
      permissions: ["apps", "sound"],
      published: "2026-12-20T10:00:00.000Z",
      version: "2.4.0",
    });
    expect(version?.integrity).toStartWith("sha512-");
  });

  test("shows a newer version with no more reading", async () => {
    const { held, version } = await check({ "2.4.0": {}, "2.10.0": {} });
    expect(version?.version).toBe("2.10.0");
    expect(held).toBeUndefined();
  });

  test("holds one that asks for more, and keeps showing the last", async () => {
    const { held, version } = await check({
      "2.4.0": {},
      "2.5.0": {
        manifest: {
          domicile: { permissions: ["apps", "screen"], shell: "dist/shell.js" },
        },
      },
    });
    expect(version?.version).toBe("2.4.0");
    expect(held).toEqual({ version: "2.5.0", why: "asks for more: screen" });
  });

  test("counts each website it uses", async () => {
    const reads = (site: string) => ({
      manifest: {
        domicile: {
          permissions: [],
          shell: "dist/shell.js",
          sites: { [site]: {} },
        },
      },
    });
    const read = async (permissions: string[], site: string) => {
      const { held, version } = await check(
        { "2.4.0": reads(site) },
        { listing: { permissions } },
      );
      return held?.why ?? version?.permissions;
    };
    const mail = "signed-in-pages https://mail.google.com";
    expect(await read([mail], "https://mail.google.com")).toEqual([mail]);
    expect(await read(["signed-in-pages"], "https://mail.google.com")).toEqual([
      mail,
    ]);
    expect(await read([mail], "https://bank.example")).toBe(
      "asks for more: signed-in-pages https://bank.example",
    );
    expect(await read([mail], "http://mail.google.com")).toBe(
      "asks for a permission there isn't: signed-in-pages http://mail.google.com",
    );
  });

  test("holds a site listed with what the launcher refuses", async () => {
    const { held } = await check({
      "2.4.0": {
        manifest: {
          domicile: {
            permissions: [],
            shell: "dist/shell.js",
            sites: { "https://mail.google.com": { permissions: [] } },
          },
        },
      },
    });
    expect(held?.why).toContain("has a package.json that doesn't read");
  });

  test("shows what a version asks for, not all it was allowed", async () => {
    const { version } = await check({
      "2.4.0": {
        manifest: { domicile: { permissions: [], shell: "dist/shell.js" } },
      },
    });
    expect(version?.permissions).toEqual([]);
  });

  test("goes no further than what npm gives as the latest", async () => {
    const { held, version } = await check(
      { "2.4.0": {}, "2.5.0": {} },
      { latest: "2.4.0" },
    );
    expect(version?.version).toBe("2.4.0");
    expect(held).toBeUndefined();
  });

  test("never goes back past the version that was read", async () => {
    const { held, version } = await check({
      "2.3.0": {},
      "2.4.0": { provenance: undefined },
    });
    expect(version).toBeUndefined();
    expect(held?.version).toBe("2.4.0");
  });

  test("passes over previews", async () => {
    const { version } = await check({
      "2.4.0": {},
      "2.5.0": {},
      "2.5.0-beta.1": {},
    });
    expect(version?.version).toBe("2.5.0");
  });

  /** 2.4.0 and 2.4.1, which pass, and then as many that don't. */
  const failing = (count: number): Record<string, Version> => ({
    "2.4.0": {},
    "2.4.1": {},
    ...Object.fromEntries(
      Array.from({ length: count }, (_, at) => [
        `2.4.${String(at + 2)}`,
        { provenance: undefined },
      ]),
    ),
  });

  test("keeps the last that passed over several that don't", async () => {
    const { held, version } = await check(failing(4));
    expect(version?.version).toBe("2.4.1");
    expect(held?.version).toBe("2.4.5");
  });

  test("reads the 20 newest at most, and then the one that was read", async () => {
    const { version } = await check(failing(20));
    expect(version?.version).toBe("2.4.0");
  });

  test("says when npm has no such package", async () => {
    expect(
      await check({ "2.4.0": {} }, { listing: { package: "harbor-desk" } }),
    ).toEqual({ held: { version: "2.4.0", why: "isn't on npm" } });
  });

  test("says when the version that was read is gone", async () => {
    expect(await check({ "2.3.0": {} })).toEqual({
      held: { version: "2.4.0", why: "isn't on npm" },
    });
  });

  test.each<[string, Version, string]>([
    [
      "its maker withdrew",
      { deprecated: "broken" },
      "was withdrawn by its maker: broken",
    ],
    [
      "nothing says was built from its source",
      { provenance: undefined },
      "wasn't published from its repository: publish it from GitHub Actions with npm publish --provenance",
    ],
    [
      "was built from somewhere else",
      { provenance: { repository: "https://github.com/someone/else" } },
      "was built from https://github.com/someone/else",
    ],
    [
      "isn't what was built",
      { provenance: { sha512: "00" } },
      "isn't the package its repository built",
    ],
    [
      "has no license",
      { manifest: { license: undefined } },
      "names no license in its package.json",
    ],
    [
      "calls itself something else",
      { manifest: { name: "port" } },
      "calls itself port 2.4.0 in its package.json",
    ],
    [
      "lists no permissions",
      { manifest: { domicile: { shell: "dist/shell.js" } } },
      "lists no permissions in its package.json: list what it uses, or [] for none",
    ],
    [
      "names a module it doesn't have",
      { manifest: { domicile: { permissions: [], shell: "dist/gone.js" } } },
      "has no dist/gone.js, which its package.json names as the shell",
    ],
    [
      "has no package.json",
      { tarball: tarball([{ path: "package/a.js" }]) },
      "has no package.json",
    ],
    [
      "has a package.json that doesn't read",
      { tarball: tarball([{ body: "{", path: "package/package.json" }]) },
      "has a package.json that isn't JSON",
    ],
    [
      "has an archive that doesn't read",
      { tarball: tarball([...shellEntries(), ...shellEntries()]) },
      "has package.json in it twice",
    ],
  ])("refuses a version that %s", async (_name, version, why) => {
    expect(await refusal(version)).toBe(why);
  });

  test("refuses a permission there isn't", async () => {
    expect(
      await refusal({
        manifest: {
          domicile: { permissions: ["all"], shell: "dist/shell.js" },
        },
      }),
    ).toStartWith("asks for a permission there isn't: all");
  });

  test("finds a module its package.json writes with ./", async () => {
    const { version } = await check({
      "2.4.0": {
        manifest: { domicile: { permissions: [], shell: "./dist/shell.js" } },
      },
    });
    expect(version?.version).toBe("2.4.0");
  });

  test("refuses a package that is too big to read", async () => {
    const { held } = await checkShell(harbor, {
      ...fakeRegistry({ "2.4.0": {} }),
      tarball: () => Promise.resolve(undefined),
    });
    expect(held?.why).toBe("is too big");
  });

  test("refuses what npm sent when it isn't what npm promised", async () => {
    const registry = fakeRegistry({ "2.4.0": {} });
    const { held } = await checkShell(harbor, {
      ...registry,
      tarball: () => Promise.resolve(tarball(shellEntries({ license: "GPL" }))),
    });
    expect(held?.why).toBe("isn't the package npm says it is");
  });
});
