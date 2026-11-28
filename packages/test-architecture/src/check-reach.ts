// Fails when a package has a source file nothing reaches, or publishes one
// only its tests reach. See the README's "Reach".

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import type { File, Shipping } from "./reach";
import { unreached } from "./reach";

const root = path.resolve(import.meta.dir, "../../..");
const tracked = execFileSync("git", ["ls-files"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => file !== "");
const texts = new Map(
  tracked.flatMap((file): [string, string][] => {
    const text = readFileSync(path.join(root, file), "utf8");
    return text.includes("\0") ? [] : [[file, text]];
  }),
);

const directories = tracked
  .filter((file) => /^packages\/[^/]+\/package\.json$/.test(file))
  .map((file) => path.dirname(file));
const packageOf = (file: string) =>
  /^packages\/[^/]+/.exec(file)?.[0] ?? undefined;

// Each package's files that a file elsewhere in the repository names by its
// path from the root: a workflow, the flake, another package's build.
const namedOutside = new Map<string, string[]>(
  directories.map((directory) => [directory, []]),
);
for (const [file, text] of texts) {
  if (/\.(md|mdx|txt)$/.test(file)) {
    continue;
  }
  for (const [name] of text.matchAll(/packages\/[a-z0-9-]+\/[^\s"'`):;,]+/g)) {
    const directory = packageOf(name);
    if (directory !== undefined && directory !== packageOf(file)) {
      namedOutside.get(directory)?.push(name);
    }
  }
}

const found: string[] = [];
let checked = 0;
for (const directory of directories) {
  const prefix = `${directory}/`;
  const manifest = JSON.parse(
    texts.get(`${directory}/package.json`) ?? "{}",
  ) as Shipping["manifest"] & {
    readonly name?: string;
    readonly dependencies?: Record<string, string>;
    readonly devDependencies?: Record<string, string>;
  };
  const files: File[] = [...texts]
    .filter(([file]) => file.startsWith(prefix))
    .map(([file, text]) => ({ path: file.slice(prefix.length), text }));
  const name = manifest.name ?? directory;
  const result = unreached(
    {
      directory,
      manifest,
      namedOutside: namedOutside.get(directory) ?? [],
      next: "next" in { ...manifest.dependencies, ...manifest.devDependencies },
    },
    files,
  );
  checked += files.length;
  found.push(
    ...result.unreached.map(
      (file) => `${directory}/${file} is reached by nothing: remove it`,
    ),
    ...result.testOnly.map(
      (file) =>
        `${directory}/${file} is published in ${name}, but only its tests reach it: name it *.fixture.ts and leave it out of \`files\``,
    ),
  );
}
if (found.length > 0) {
  process.stdout.write(`${found.join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(
  `PASS: something reaches each of ${checked} files in packages, and none publishes a file only its tests use\n`,
);
