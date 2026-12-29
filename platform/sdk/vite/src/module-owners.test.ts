import { describe, expect, it } from "bun:test";

import type { Link } from "./module-owners";
import { moduleOwners } from "./module-owners";

/** A tree of package.json files, by directory. */
const tree =
  (manifests: Readonly<Record<string, unknown>>) =>
  (directory: string): string | undefined =>
    directory in manifests ? JSON.stringify(manifests[directory]) : undefined;

const WHY = { why: "Fetches." };
const NETWORK = { files: { "src/fetch.ts": 1 }, why: "Fetches." };

/** Each file's package, by its key and what it may use. */
const ownersOf = (
  files: readonly string[],
  root: string,
  manifests: Readonly<Record<string, unknown>>,
  {
    links = [],
    workspaces = [],
  }: {
    readonly links?: readonly Link[];
    readonly workspaces?: readonly string[];
  } = {},
) => {
  const ownerOf = moduleOwners(root, tree(manifests), () => links, workspaces);
  return files.map((file) => {
    const { dependency, key, policy, unlimited } = ownerOf(file);
    return { dependency, key, policy: unlimited ? "anything" : policy };
  });
};

describe(moduleOwners, () => {
  describe("the build", () => {
    it("has the policy its package lists", () => {
      expect(
        ownersOf(["/w/src/index.ts"], "/w/src", {
          "/w": {
            name: "a",
            policy: { layer: "sdk", network: NETWORK },
            version: "1.0.0",
          },
        }),
      ).toEqual([
        { dependency: false, key: "a@1.0.0", policy: { network: NETWORK } },
      ]);
    });

    // As a user's own config, which may use anything.
    it("has no policy when its package lists none", () => {
      expect(
        ownersOf(["/w/index.ts"], "/w", { "/w": { name: "mine" } }),
      ).toEqual([{ dependency: false, key: "mine", policy: "anything" }]);
    });

    // So a user can grant a package they install the network, and no more.
    it("may use anything when its policy lists only its dependencies", () => {
      expect(
        ownersOf(["/w/index.ts"], "/w", {
          "/w": { policy: { dependencies: { dep: { network: WHY } } } },
        }),
      ).toEqual([{ dependency: false, key: ".", policy: "anything" }]);
    });

    it("has the files no package names", () => {
      expect(ownersOf(["/w/index.ts"], "/w", { "/w": {} })).toEqual([
        { dependency: false, key: ".", policy: "anything" },
      ]);
    });

    // `domicile <package>` builds a shell the user installed.
    it("is the package it is in, under node_modules too", () => {
      expect(
        ownersOf(["/c/node_modules/s/src/index.tsx"], "/c/node_modules/s/src", {
          "/c": {},
          "/c/node_modules/s": { name: "s", policy: { network: NETWORK } },
        }),
      ).toEqual([
        { dependency: false, key: "s", policy: { network: NETWORK } },
      ]);
    });
  });

  describe("a dependency", () => {
    it("gets nothing, whatever its own policy says", () => {
      expect(
        ownersOf(["/w/node_modules/dep/index.js"], "/w", {
          "/w": {},
          "/w/node_modules/dep": {
            policy: "unparsed",
            version: "2.0.0",
          },
        }),
      ).toEqual([{ dependency: true, key: "dep@2.0.0", policy: {} }]);
    });

    // Its folder is the install's to name.
    it("can't name itself another", () => {
      expect(
        ownersOf(["/w/node_modules/evil/index.js"], "/w", {
          "/w": {},
          "/w/node_modules/evil": { name: "trusted", version: "1.0.0" },
        }),
      ).toEqual([{ dependency: true, key: "evil@1.0.0", policy: {} }]);
    });

    it("can't bring a copy that passes as an installed one", () => {
      const ownerOf = moduleOwners(
        "/w",
        tree({
          "/w": {},
          "/w/node_modules/.bun/trusted@1.0.0/node_modules/trusted": {},
          "/w/node_modules/evil/node_modules/trusted": {},
        }),
        () => [],
        [],
      );
      expect(
        ownerOf(
          "/w/node_modules/.bun/trusted@1.0.0/node_modules/trusted/index.js",
        ).installed,
      ).toBe(true);
      expect(
        ownerOf("/w/node_modules/evil/node_modules/trusted/index.js").installed,
      ).toBe(false);
    });

    it("fails the build with no package.json", () => {
      expect(() =>
        ownersOf(["/w/node_modules/dep/index.js"], "/w", { "/w": {} }),
      ).toThrow("/w/node_modules/dep has no package.json");
    });
  });

  describe("one of Domicile's packages from npm", () => {
    const SDK = "/w/node_modules/@domicile-desktop/sdk";
    const REACT = "/w/node_modules/@domicile-desktop/sdk-react";
    const sdk = { policy: { network: NETWORK }, version: "3.0.0" };

    it("has the policy it lists where the build depends on it", () => {
      expect(
        ownersOf([`${REACT}/index.js`, `${SDK}/index.js`], "/w", {
          "/w": { dependencies: { "@domicile-desktop/sdk-react": "1" } },
          [REACT]: {
            dependencies: { "@domicile-desktop/sdk": "3" },
            version: "1.0.0",
          },
          [SDK]: sdk,
        }),
      ).toEqual([
        {
          dependency: false,
          key: "@domicile-desktop/sdk-react@1.0.0",
          policy: {},
        },
        {
          dependency: false,
          key: "@domicile-desktop/sdk@3.0.0",
          policy: { network: NETWORK },
        },
      ]);
    });

    // As an alias of another package, which can name itself anything.
    it("is a dependency where only another dependency has it", () => {
      expect(
        ownersOf([`${SDK}/index.js`], "/w", {
          "/w": { dependencies: { dep: "1" } },
          "/w/node_modules/dep": {
            dependencies: { "@domicile-desktop/sdk": "npm:evil@1" },
          },
          [SDK]: sdk,
        }),
      ).toEqual([
        { dependency: true, key: "@domicile-desktop/sdk@3.0.0", policy: {} },
      ]);
    });
  });

  describe("a package inside the build", () => {
    // As a dependency a package manager links in from a cache in the build,
    // leaving its name out to pass as the build's own.
    it("is a dependency, and its own where it names none", () => {
      expect(
        ownersOf(
          ["/p/cache/evil@1/index.js"],
          "/p",
          {
            "/p": { name: "desk" },
            "/p/cache/evil@1": { version: "1.0.0" },
          },
          { workspaces: ["/p"] },
        ),
      ).toEqual([{ dependency: true, key: "./cache/evil@1", policy: {} }]);
    });

    it("has its policy where a workspace lists it", () => {
      expect(
        ownersOf(["/w/a/x.js", "/w/b/x.js", "/w/c/x.js"], "/w", {
          "/w": { policy: { layer: "app" }, workspaces: ["a", "b", "c", "!c"] },
          "/w/a": { name: "a", policy: { network: NETWORK } },
          "/w/b": { name: "b" },
          "/w/c": { name: "c", policy: { network: NETWORK } },
        }),
      ).toEqual([
        { dependency: false, key: "a", policy: { network: NETWORK } },
        { dependency: false, key: "b", policy: {} },
        { dependency: true, key: "c", policy: {} },
      ]);
    });

    it("may use anything where neither it nor the build lists a policy", () => {
      expect(
        ownersOf(["/w/a/x.js"], "/w", {
          "/w": { workspaces: ["a"] },
          "/w/a": { name: "a" },
        }),
      ).toEqual([{ dependency: false, key: "a", policy: "anything" }]);
    });
  });

  // A desk config's files may be links into the nix store or a dotfiles
  // checkout, as home-manager and stow make them: vite names each by its real
  // path, outside the build's root.
  describe("a file the build links to", () => {
    it("is the build's, whatever package holds it there", () => {
      expect(
        ownersOf(
          ["/dots/desk/domicile.tsx"],
          "/home/cfg",
          {
            "/dots": { name: "dotfiles", policy: { network: NETWORK } },
            "/home/cfg": { policy: { layer: "app" } },
          },
          { links: [{ directory: false, target: "/dots/desk/domicile.tsx" }] },
        ),
      ).toEqual([{ dependency: false, key: ".", policy: {} }]);
    });

    it("in a linked directory, is a package's in it, or the build's", () => {
      expect(
        ownersOf(
          ["/dots/desk/a.ts", "/dots/desk/lib/b.ts"],
          "/home/cfg",
          {
            "/dots": { name: "dotfiles", policy: { network: NETWORK } },
            "/dots/desk/lib": { name: "lib", version: "1.0.0" },
            "/home/cfg": { policy: { layer: "app" } },
          },
          { links: [{ directory: true, target: "/dots/desk" }] },
        ),
      ).toEqual([
        { dependency: false, key: ".", policy: {} },
        { dependency: true, key: "lib@1.0.0", policy: {} },
      ]);
    });

    it("lends nothing to a file beside it", () => {
      expect(() =>
        ownersOf(
          ["/store/x/other.ts"],
          "/home/cfg",
          { "/home/cfg": {} },
          { links: [{ directory: false, target: "/store/x/domicile.tsx" }] },
        ),
      ).toThrow("no package owns /store/x/other.ts");
    });
  });

  describe("a file outside the build", () => {
    // A workspace package, linked into node_modules, which vite reads through.
    it("is the package's a monorepo lists", () => {
      expect(
        ownersOf(["/w/lib/src/a.ts"], "/w/shell", {
          "/w": { workspaces: { packages: ["lib"] } },
          "/w/lib": { name: "lib", policy: { network: NETWORK } },
          "/w/shell": {},
        }),
      ).toEqual([
        { dependency: false, key: "lib", policy: { network: NETWORK } },
      ]);
    });

    it.each(["./packages/*", "packages/*/"])(
      "is the package's a workspace lists as %s",
      (pattern) => {
        expect(
          ownersOf(["/w/packages/a/i.ts"], "/w/shell", {
            "/w": { workspaces: [pattern] },
            "/w/packages/a": { name: "a", policy: { network: NETWORK } },
            "/w/shell": {},
          }),
        ).toEqual([
          { dependency: false, key: "a", policy: { network: NETWORK } },
        ]);
      },
    );

    // As the builder gives the Domicile install's.
    it("is the package's a given workspace lists", () => {
      expect(
        ownersOf(
          ["/d/platform/sdk/a.ts"],
          "/w",
          {
            "/d": { workspaces: ["platform/*"] },
            "/d/platform/sdk": { name: "sdk", policy: { network: NETWORK } },
            "/w": {},
          },
          { workspaces: ["/d"] },
        ),
      ).toEqual([
        { dependency: false, key: "sdk", policy: { network: NETWORK } },
      ]);
    });

    // As bun's symlink backend links a dependency's files to its cache.
    it("fails the build where none lists its package", () => {
      expect(() =>
        ownersOf(["/cache/dep@1/index.js"], "/w/shell", {
          "/cache/dep@1": { name: "dep", version: "1" },
          "/w": { workspaces: ["lib"] },
          "/w/shell": {},
        }),
      ).toThrow(
        "no package owns /cache/dep@1/index.js: it is outside the build, and no workspace's package holds it",
      );
    });

    // A dependency controls every manifest in it, so none of them is trusted.
    it("is not a package's its own path lists", () => {
      expect(() =>
        ownersOf(["/cache/dep@1/lib/index.js"], "/w", {
          "/cache/dep@1": { name: "dep", workspaces: ["lib"] },
          "/cache/dep@1/lib": { name: "lib", policy: { network: NETWORK } },
          "/w": {},
        }),
      ).toThrow("no workspace's package holds it");
    });
  });

  it("reads links only for a file outside the build", () => {
    const ownerOf = moduleOwners(
      "/w",
      tree({ "/w": {} }),
      () => {
        throw new Error("walked");
      },
      [],
    );
    expect(ownerOf("/w/a.ts").key).toBe(".");
  });
});
