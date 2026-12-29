import { describe, expect, it } from "bun:test";

import type { Manifest } from "./project";
import {
  buildReach,
  confineArguments,
  installReach,
  packageGround,
  Sockets,
  settingsFiles,
  userGround,
} from "./reach";

/** The ground of a shell at `/home/me/desk`, given the files there are. */
const groundOf = (
  files: Record<string, string>,
  {
    exists = [],
    manifest,
    links = {},
    manifests = {},
  }: {
    readonly exists?: readonly string[];
    readonly links?: Record<string, string>;
    readonly manifest?: Manifest;
    readonly manifests?: Record<string, Manifest>;
  } = {},
) =>
  userGround("/home/me/desk", new Map(Object.entries(files)), manifest, {
    exists: (file) => exists.includes(file),
    holdsHome: (directory) => ["/", "/home"].includes(directory),
    isOutput: (file) => file.startsWith("/home/me/desk/styled-system/"),
    manifestIn: (directory) => manifests[directory],
    real: (file) => links[file] ?? file,
  });

describe("userGround", () => {
  it("is the project, and what the user's own files outside it are", () => {
    expect(
      groundOf({
        "/home/me/desk/shell.ts": "",
        "/home/me/lib/clock.ts": "",
      }),
    ).toEqual({
      installs: "/home/me/desk",
      read: ["/home/me/desk", "/home/me/lib/clock.ts"],
      variables: [],
    });
  });

  it("is the whole workspace the project is in", () => {
    const { installs, read } = groundOf(
      { "/home/me/desk/shell.ts": "", "/home/me/lib/clock.ts": "" },
      { manifests: { "/home/me": { workspaces: ["./*/"] } } },
    );
    expect(installs).toBe("/home/me");
    expect(read).toEqual(["/home/me"]);
  });

  it("is the project alone where the workspace above doesn't list it, or holds the user's home", () => {
    for (const manifests of [
      { "/home/me": { workspaces: ["apps/*"] } },
      { "/home/me": { workspaces: ["*", "!desk"] } },
      { "/home": { workspaces: ["me/*"] } },
    ]) {
      expect(groundOf({}, { manifests }).installs).toBe("/home/me/desk");
    }
  });

  it("has what the user's own files are links to", () => {
    expect(
      groundOf(
        { "/home/me/desk/shell.ts": "" },
        { links: { "/home/me/desk/shell.ts": "/home/me/dotfiles/shell.ts" } },
      ).read,
    ).toEqual(["/home/me/desk", "/home/me/dotfiles/shell.ts"]);
  });

  it("has the packages installed above the project, and the manifests there", () => {
    expect(
      groundOf(
        {},
        { exists: ["/home/me/node_modules", "/home/me/package.json"] },
      ).read,
    ).toEqual([
      "/home/me/desk",
      "/home/me/node_modules",
      "/home/me/package.json",
    ]);
  });

  it("has the local packages the user's manifest names", () => {
    expect(
      groundOf(
        {},
        {
          exists: ["/home/me", "/home/me/lib", "/srv/other"],
          manifest: {
            dependencies: {
              gone: "file:../gone",
              home: "file:..",
              lib: "file:../lib",
              other: "/srv/other",
              zod: "^4",
            },
          },
        },
      ).read,
    ).toEqual(["/home/me/desk", "/home/me/lib", "/srv/other"]);
  });

  it("takes nothing from a file a build wrote", () => {
    expect(
      groundOf(
        { "/home/me/desk/styled-system/css.js": "process.env.TOKEN" },
        {
          links: {
            "/home/me/desk/styled-system/css.js": "/home/me/.ssh/id",
          },
        },
      ),
    ).toEqual({
      installs: "/home/me/desk",
      read: ["/home/me/desk"],
      variables: [],
    });
  });

  it("names the variables the user's files read, and none a package's do", () => {
    expect(
      groundOf({
        "/home/me/desk/node_modules/kit/index.js": "process.env.TOKEN",
        "/home/me/desk/shell.ts": "process.env.DESK + process.env.THEME_2",
      }).variables,
    ).toEqual(["DESK", "THEME_2"]);
  });
});

const VARIABLES = {
  DESK: "lyra",
  HOME: "/home/me",
  HTTPS_PROXY: "http://proxy",
  NPM_TOKEN: "hidden",
  PATH: "/usr/bin",
  SSL_CERT_FILE: "/srv/ca.pem",
  TOKEN: "hidden",
};

describe("installReach", () => {
  it("writes the project, reads the user's registry settings, and gets the variables they name", () => {
    expect(
      installReach(
        {
          bun: "/usr/bin/bun",
          cache: "/cache/install",
          installs: "/home/me/desk",
          read: ["/home/me/lib"],
          scratch: "/cache/scratch",
        },
        new Map([["/home/me/.npmrc", "//r.example/:_authToken=${NPM_TOKEN}"]]),
        VARIABLES,
        (file) => file === "/srv/ca.pem",
      ),
    ).toEqual({
      environment: {
        BUN_INSTALL_CACHE_DIR: "/cache/install",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        HOME: "/home/me",
        HTTPS_PROXY: "http://proxy",
        NPM_TOKEN: "hidden",
        PATH: "/usr/bin",
        SSL_CERT_FILE: "/srv/ca.pem",
        TMPDIR: "/cache/scratch",
      },
      installs: true,
      read: ["/usr/bin/bun", "/home/me/lib", "/home/me/.npmrc", "/srv/ca.pem"],
      sockets: Sockets.Internet,
      write: ["/home/me/desk", "/cache/install", "/cache/scratch"],
    });
  });
});

describe("buildReach", () => {
  it("reads the shell and Domicile, writes its scratch, and opens no socket", () => {
    expect(
      buildReach(
        {
          bun: "/usr/bin/bun",
          domicile: "/usr/libexec/domicile/workspace",
          ground: packageGround("/cache/packages/abc", () => false),
          scratch: "/cache/scratch",
          write: [],
        },
        VARIABLES,
      ),
    ).toEqual({
      environment: {
        HOME: "/home/me",
        PATH: "/usr/bin",
        TMPDIR: "/cache/scratch",
        XDG_CACHE_HOME: "/cache/scratch",
      },
      installs: false,
      read: [
        "/usr/bin/bun",
        "/usr/libexec/domicile/workspace",
        "/cache/packages/abc",
      ],
      sockets: Sockets.None,
      write: ["/cache/scratch"],
    });
  });

  it("gets the variables the user's own files name", () => {
    const { environment } = buildReach(
      {
        bun: "/usr/bin/bun",
        domicile: "/usr/libexec/domicile/workspace",
        ground: { installs: "/d", read: ["/d"], variables: ["DESK", "UNSET"] },
        scratch: "/cache/scratch",
        write: [],
      },
      VARIABLES,
    );
    expect(environment.DESK).toBe("lyra");
    expect(Object.keys(environment)).not.toContain("UNSET");
  });
});

describe("confineArguments", () => {
  it("is `domicile-confine`'s options, up to the program", () => {
    const reach = {
      environment: {},
      installs: true,
      read: ["/a", "/b"],
      sockets: Sockets.Internet,
      write: ["/c"],
    };
    expect(confineArguments(reach)).toEqual([
      "--read",
      "/a",
      "--read",
      "/b",
      "--write",
      "/c",
      "--internet",
      "--installs",
      "--",
    ]);
    expect(
      confineArguments({
        ...reach,
        installs: false,
        read: [],
        sockets: Sockets.Listening,
      }),
    ).toEqual(["--write", "/c", "--listen", "--"]);
  });
});

describe("settingsFiles", () => {
  it("is where Bun looks for a user's settings", () => {
    expect(
      settingsFiles({ HOME: "/home/me", XDG_CONFIG_HOME: "/home/me/.config" }),
    ).toEqual([
      "/home/me/.npmrc",
      "/home/me/.bunfig.toml",
      "/home/me/.config/.npmrc",
      "/home/me/.config/.bunfig.toml",
    ]);
  });
});
