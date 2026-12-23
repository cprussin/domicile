// An npm registry on loopback, for tests that install packages.

import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Release = {
  /** Its files besides `package.json`, by their paths in the package. */
  readonly files: Readonly<Record<string, string>>;
  readonly manifest?: Readonly<Record<string, unknown>>;
  readonly name: string;
  /** Days since it was published. */
  readonly age?: number;
  readonly version: string;
};

type Published = Release & { readonly tarball: Uint8Array };

/** Starts a registry with nothing in it. The last version published is the latest. */
export const startRegistry = () => {
  const releases: Published[] = [];
  const server = Bun.serve({
    fetch: ({ url }) => {
      const { origin, pathname } = new URL(url);
      const asked = decodeURIComponent(pathname.slice(1));
      const tarball = releases.find((release) => fileOf(release) === asked);
      const versions = releases.filter(({ name }) => name === asked);
      if (tarball !== undefined) {
        return new Response(tarball.tarball);
      } else if (versions.length === 0) {
        return new Response("{}", { status: 404 });
      } else {
        return Response.json(packumentOf(origin, asked, versions));
      }
    },
    hostname: "127.0.0.1",
    port: 0,
  });
  return {
    publish: async (release: Release): Promise<void> => {
      releases.push({ ...release, tarball: await packed(release) });
    },
    stop: () => server.stop(true),
    url: server.url.href,
  };
};

const fileOf = ({ name, version }: Release): string => `${name}-${version}.tgz`;

const packumentOf = (
  origin: string,
  name: string,
  versions: readonly Published[],
) => ({
  "dist-tags": { latest: versions.at(-1)?.version },
  name,
  time: Object.fromEntries(
    versions.map(({ age = 0, version }) => [
      version,
      new Date(Date.now() - age * 24 * 60 * 60 * 1000).toISOString(),
    ]),
  ),
  versions: Object.fromEntries(
    versions.map((release) => [
      release.version,
      {
        ...manifestOf(release),
        dist: {
          integrity: `sha512-${new Bun.CryptoHasher("sha512").update(release.tarball).digest("base64")}`,
          tarball: `${origin}/${fileOf(release)}`,
        },
      },
    ]),
  ),
});

const manifestOf = ({ manifest, name, version }: Release) => ({
  ...manifest,
  name,
  version,
});

const packed = async (release: Release): Promise<Uint8Array> => {
  const directory = await mkdtemp(path.join(tmpdir(), "registry-"));
  const files = {
    ...release.files,
    "package.json": JSON.stringify(manifestOf(release)),
  };
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(directory, "package", name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  await Bun.$`tar -czf package.tgz package`.cwd(directory);
  return Bun.file(path.join(directory, "package.tgz")).bytes();
};
