// Picks the version of a shell the gallery shows: the newest that was built
// from its repository, reads, and asks for nothing it wasn't allowed. A newer
// one that fails is held, with why.

import { createHash } from "node:crypto";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

import type { Listing } from "./listing";
import type { PackageFiles } from "./package-files";
import { packageFiles } from "./package-files";
import { wantedSchema } from "./permissions";
import type { Provenance, Published, Registry } from "./registry";
import { compareVersions, isRelease } from "./version";

/**
 * How many versions are read, newest first, before the one a maintainer read:
 * more than a maker releases while one waits for a permission, and few enough
 * that a package with hundreds that fail doesn't stall the index.
 */
const NEWEST = 20;

export type CheckedVersion = {
  commit: string;
  integrity: string;
  license: string;
  /** Each with its website after it, where it is for one. */
  permissions: string[];
  published: string;
  version: string;
};

export type HeldVersion = { version: string; why: string };

export type CheckedShell = {
  /** The newest version, when it isn't the one shown. */
  held?: HeldVersion;
  /** The version shown; undefined when none passes. */
  version?: CheckedVersion;
};

export const checkShell = async (
  listing: Listing,
  registry: Registry,
): Promise<CheckedShell> => {
  const candidates = toCheck(
    listing,
    await registry.published(listing.package),
  );
  let held: HeldVersion | undefined;
  for (const candidate of candidates) {
    const checked = (
      await checkVersion(listing, candidate, registry)
    ).match<CheckedShell>({
      Err: (why) => ({ held: { version: candidate.version, why } }),
      Ok: (version) => ({ version }),
    });
    held ??= checked.held;
    if (checked.version !== undefined) {
      return { ...(held !== undefined && { held }), version: checked.version };
    }
  }
  return { held: held ?? { version: listing.read, why: "isn't on npm" } };
};

type Candidate = Published["versions"][number];

const toCheck = (
  { read }: Listing,
  published: Published | undefined,
): Candidate[] => {
  const latest = published?.latest ?? read;
  const newer = (published?.versions ?? [])
    .filter(
      ({ version }) =>
        isRelease(version) &&
        compareVersions(version, read) > 0 &&
        // A preview can be the latest; then every release before it counts.
        (!isRelease(latest) || compareVersions(version, latest) <= 0),
    )
    .toSorted((a, b) => compareVersions(b.version, a.version))
    .slice(0, NEWEST);
  return [
    ...newer,
    ...(published?.versions ?? []).filter(({ version }) => version === read),
  ];
};

const checkVersion = async (
  listing: Listing,
  { deprecated, integrity, published, tarball, version }: Candidate,
  registry: Registry,
): Promise<Result<CheckedVersion, string>> => {
  if (deprecated === undefined) {
    const [provenance, bytes] = await Promise.all([
      registry.provenance(listing.package, version),
      registry.tarball(tarball),
    ]);
    return bytes === undefined
      ? Err("is too big")
      : promised(bytes, integrity)
          .andThen((sha512) => builtFrom(listing, provenance, sha512))
          .andThen((commit) =>
            packageFiles(bytes)
              .andThen((files) => readManifest(listing, version, files))
              .map((manifest) => ({
                ...manifest,
                commit,
                integrity,
                published,
                version,
              })),
          );
  } else {
    return Err(`was withdrawn by its maker: ${deprecated}`);
  }
};

/** The tarball's sha512 in hex, if it is the one npm promised. */
const promised = (
  bytes: Uint8Array,
  integrity: string,
): Result<string, string> => {
  const sha512 = createHash("sha512").update(bytes).digest();
  return `sha512-${sha512.toString("base64")}` === integrity
    ? Ok(sha512.toString("hex"))
    : Err("isn't the package npm says it is");
};

/** The commit a version was built from, if its repository built it. */
const builtFrom = (
  { repository }: Listing,
  provenance: Provenance | undefined,
  sha512: string,
): Result<string, string> => {
  if (provenance === undefined) {
    return Err(
      "wasn't published from its repository: publish it from GitHub Actions with npm publish --provenance",
    );
  } else if (provenance.repository === repository) {
    return provenance.sha512 === sha512
      ? Ok(provenance.commit)
      : Err("isn't the package its repository built");
  } else {
    return Err(`was built from ${provenance.repository}`);
  }
};

const manifestSchema = z.object({
  domicile: z
    .object({
      permissions: z.array(z.string()).optional(),
      shell: z.string().optional(),
      sites: z
        .record(z.string(), z.strictObject({ reason: z.string().optional() }))
        .default({}),
    })
    .optional(),
  license: z.string().min(1).optional(),
  name: z.string(),
  version: z.string(),
});

type Manifest = z.infer<typeof manifestSchema>;

const readManifest = (
  listing: Listing,
  version: string,
  files: PackageFiles,
): Result<Pick<CheckedVersion, "license" | "permissions">, string> =>
  parseManifest(files).andThen(({ domicile, license, name, version: own }) => {
    if (name !== listing.package || own !== version) {
      return Err(`calls itself ${name} ${own} in its package.json`);
    } else if (license === undefined) {
      return Err("names no license in its package.json");
    } else {
      return shellModule(domicile?.shell, files)
        .andThen(() => allowed(listing, domicile))
        .map((permissions) => ({ license, permissions }));
    }
  });

const parseManifest = (files: PackageFiles): Result<Manifest, string> => {
  const file = files.get("package.json");
  if (file === undefined) {
    return Err("has no package.json");
  } else {
    return parseJson(new TextDecoder().decode(file)).andThen(({ json }) => {
      const { data, error } = manifestSchema.safeParse(json);
      return data === undefined
        ? Err(`has a package.json that doesn't read: ${z.prettifyError(error)}`)
        : Ok(data);
    });
  }
};

const parseJson = (text: string): Result<{ json: unknown }, string> => {
  try {
    return Ok({ json: JSON.parse(text) });
  } catch {
    return Err("has a package.json that isn't JSON");
  }
};

const shellModule = (
  shell: string | undefined,
  files: PackageFiles,
): Result<string, string> => {
  if (shell === undefined) {
    return Err("names no domicile.shell in its package.json");
  } else {
    return files.has(shell.replace(/^\.\//, ""))
      ? Ok(shell)
      : Err(`has no ${shell}, which its package.json names as the shell`);
  }
};

/** What the version asks for, if the listing allows it all. */
const allowed = (
  listing: Listing,
  domicile: Manifest["domicile"],
): Result<string[], string> => {
  if (domicile?.permissions === undefined) {
    return Err(
      "lists no permissions in its package.json: list what it uses, or [] for none",
    );
  } else {
    const wanted = [
      ...domicile.permissions,
      ...Object.keys(domicile.sites).map((site) => `signed-in-pages ${site}`),
    ];
    const unknown = wanted.filter(
      (name) => !wantedSchema.safeParse(name).success,
    );
    // One for every website covers it for each.
    const more = wanted.filter(
      (name) =>
        !listing.permissions.includes(name) &&
        !listing.permissions.includes(name.split(" ")[0] ?? name),
    );
    if (unknown.length > 0) {
      return Err(`asks for a permission there isn't: ${unknown.join(", ")}`);
    } else {
      return more.length === 0
        ? Ok(wanted)
        : Err(`asks for more: ${more.join(", ")}`);
    }
  }
};
