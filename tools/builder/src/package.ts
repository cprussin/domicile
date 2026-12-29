// Shells distributed as packages, such as `my-shell` on npm or
// `github:me/my-shell`.

import path from "node:path";

import { z } from "zod";

import type { Manifest } from "./project";

/**
 * The project directory under the cache that `spec` installs into.
 *
 * Each package gets its own project, so packages never share a lockfile and a
 * second start installs nothing.
 */
export const packageProject = (cache: string, spec: string): string =>
  path.join(cache, "packages", packageHash(spec));

/** What names `spec` in a file name. */
export const packageHash = (spec: string): string =>
  new Bun.CryptoHasher("sha256").update(spec).digest("hex");

/**
 * The installed package's name.
 *
 * Throws unless the project lists exactly one dependency. The project exists
 * for that package alone, so anything else means someone edited it by hand.
 */
export const installedName = (manifest: Manifest): string => {
  const names = Object.keys(manifest.dependencies ?? {});
  const [name] = names;
  if (names.length !== 1 || name === undefined) {
    throw new Error(
      `domicile-builder: a package's project lists one package, and this lists ${JSON.stringify(names)}`,
    );
  }
  return name;
};

/** The fields of a shell package's `package.json` read here. */
const shellManifestSchema = z.looseObject({
  domicile: z
    .looseObject({
      origins: z.array(z.string()).default([]),
      permissions: z.array(z.string()).optional(),
      reasons: z.record(z.string(), z.string()).default({}),
      shell: z.string().min(1).optional(),
      sites: z
        .record(
          z.string(),
          z.strictObject({
            reason: z.string().optional(),
          }),
        )
        .default({}),
    })
    .optional(),
  name: z.string().optional(),
});

/** What a `package.json` calls its package, if anything. */
export const nameOf = (text: string): string | undefined =>
  shellManifestSchema.parse(JSON.parse(text)).name;

/**
 * The prebuilt module a package's `package.json` names in
 * `"domicile": { "shell": "dist/shell.js" }`, relative to that file.
 * `undefined` means the package is built from its entry.
 */
export const prebuiltOf = (text: string): string | undefined =>
  shellManifestSchema.parse(JSON.parse(text)).domicile?.shell;

/**
 * The origins a `package.json` lets its shell's page load from, as in
 * `"domicile": { "origins": ["https://api.example.com"] }`. `domicile` checks
 * that each is one.
 */
export const originsOf = (text: string): readonly string[] =>
  shellManifestSchema.parse(JSON.parse(text)).domicile?.origins ?? [];

/** Why `name` can't start: it names the prebuilt `module` and has no such file. */
export const unpublished = (name: string, module: string): string =>
  `${name}'s package.json names ${module} as its shell, and the package has no such file. Its author needs to build it before publishing, and list it in "files" if git ignores it.`;

/** Why `name` can't start: importing it finds no module. */
export const noModule = (name: string): string =>
  `${name} has no module to start: its package.json names none, or one the package does not have. Its author needs "domicile": { "shell": "dist/shell.js" } in it for a built one, or "exports" for an entry Domicile builds.`;

/**
 * The permissions a `package.json` lists for its shell, as in
 * `"domicile": { "permissions": ["sound"] }`. `undefined` means it has no list,
 * which allows a shell from elsewhere nothing. `domicile` checks that each is
 * one.
 */
export const permissionsOf = (text: string): readonly string[] | undefined =>
  shellManifestSchema.parse(JSON.parse(text)).domicile?.permissions;

/**
 * Why a `package.json` says its shell wants each permission, for the question
 * the user is asked before it first runs.
 */
export const reasonsOf = (text: string): Readonly<Record<string, string>> =>
  shellManifestSchema.parse(JSON.parse(text)).domicile?.reasons ?? {};

/** A website a shell may use as the user, and why it wants to. */
export type ListedSite = {
  reason: string | undefined;
  site: string;
};

/**
 * The websites a `package.json` lists, as in `"domicile": { "sites": {
 * "https://mail.google.com": { "reason": "For the unread count" } } }`.
 * `domicile` checks that each is one.
 */
export const sitesOf = (text: string): readonly ListedSite[] =>
  Object.entries(
    shellManifestSchema.parse(JSON.parse(text)).domicile?.sites ?? {},
  ).map(([site, { reason }]) => ({ reason, site }));
