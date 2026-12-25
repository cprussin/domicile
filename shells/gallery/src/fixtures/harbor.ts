// Builds npm tarballs and a stand-in for npm, for this package's tests.

import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

import type { Provenance, Published, Registry } from "../registry";

/**
 * One thing in a tarball. `kind` is tar's type flag, a plain file's unless
 * set, and `folder` what its header puts before `path`. `format` is what it
 * says its archive is, npm's unless set.
 */
export type Entry = {
  body?: string;
  folder?: string;
  format?: string;
  kind?: string;
  path: string;
};

export const REPOSITORY = "https://github.com/harbor-desktop/harbor-shell";

export const manifest = (changes: object = {}) => ({
  domicile: { permissions: ["apps", "sound"], shell: "dist/shell.js" },
  license: "MIT",
  name: "harbor-shell",
  version: "2.4.0",
  ...changes,
});

export const shellEntries = (changes: object = {}): Entry[] => [
  { body: JSON.stringify(manifest(changes)), path: "package/package.json" },
  { body: "export {};", path: "package/dist/shell.js" },
];

export const tar = (entries: readonly Entry[]): Buffer =>
  Buffer.concat([...entries.map(block), Buffer.alloc(1024)]);

export const tarball = (entries: readonly Entry[]): Buffer =>
  gzipSync(tar(entries));

/** A pax header giving the entry after it these, each a key and its value. */
export const pax = (...records: [key: string, value: string][]): Entry => ({
  body: records.map(paxRecord).join(""),
  kind: "x",
  path: "PaxHeader/file",
});

/** What one version of a stand-in package holds. */
export type Version = {
  deprecated?: string;
  manifest?: object;
  provenance?: Partial<Provenance> | undefined;
  tarball?: Buffer;
};

/** npm, holding only `harbor-shell` at these versions. */
export const fakeRegistry = (
  versions: Record<string, Version>,
  latest: string = Object.keys(versions).at(-1) ?? "",
): Registry => {
  const bytes = (version: string) =>
    versions[version]?.tarball ??
    tarball(shellEntries({ version, ...versions[version]?.manifest }));
  return {
    provenance: (_name, version) => {
      const held = versions[version] ?? {};
      return Promise.resolve(
        "provenance" in held && held.provenance === undefined
          ? undefined
          : {
              commit: "c0ffee".padEnd(40, "0"),
              repository: REPOSITORY,
              sha512: createHash("sha512").update(bytes(version)).digest("hex"),
              ...held.provenance,
            },
      );
    },
    published: (name) =>
      Promise.resolve(
        name === "harbor-shell"
          ? {
              latest,
              versions: Object.entries(versions).map(
                ([version, held]): Published["versions"][number] => ({
                  deprecated: held.deprecated,
                  integrity: `sha512-${createHash("sha512").update(bytes(version)).digest("base64")}`,
                  published: "2026-12-20T10:00:00.000Z",
                  tarball: `https://registry.npmjs.org/harbor-shell/-/harbor-shell-${version}.tgz`,
                  version,
                }),
              ),
            }
          : undefined,
      ),
    tarball: (url) =>
      Promise.resolve(
        bytes(/-(\d.*)\.tgz$/.exec(url)?.[1] ?? "no version in the address"),
      ),
  };
};

/** A record starts with its length in bytes, which counts itself. */
const paxRecord = ([key, value]: [string, string]): string => {
  const rest = Buffer.byteLength(` ${key}=${value}\n`);
  const length = rest + String(rest + String(rest).length).length;
  return `${String(length)} ${key}=${value}\n`;
};

const block = ({
  body = "",
  folder = "",
  format = "ustar\u000000",
  kind = "0",
  path,
}: Entry): Buffer => {
  const header = Buffer.alloc(512);
  header.write(path, 0);
  header.write("0000644\0", 100);
  header.write(
    `${Buffer.byteLength(body).toString(8).padStart(11, "0")}\0`,
    124,
  );
  header.write(" ".repeat(8), 148);
  header.write(kind, 156);
  header.write(format, 257);
  header.write(folder, 345);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  const padded = Buffer.alloc(Math.ceil(Buffer.byteLength(body) / 512) * 512);
  padded.write(body);
  return Buffer.concat([header, padded]);
};
