/**
 * Bundles the SDK's `src/desktop/layer.ts` into the engine's
 * `domicile_layer.js`, as `platform/sdk/core/codegen/generate-engine-layer.ts`
 * does, so the gate can check the file it never reads is what its source
 * makes (`generated.ts`).
 *
 *   bun tools/security-gate/src/engine-layer.ts <root> <out>
 *
 * `<root>` holds only what `generated.ts` laid out: the SDK's `src/` at the
 * change's head, and the packages it bundles at the versions the head's
 * `bun.lock` names. The pull request's code is only read: macros, the one
 * thing Bun's bundler runs, are off, every file read must be under `<root>`,
 * and `generated.ts` runs this with an empty environment.
 *
 * The output must match the SDK generator's byte for byte: a change to that
 * generator's options changes what the engine runs, so it fails the gate
 * until this file (which the gate holds) agrees.
 */
import { realpathSync } from "node:fs";
import { resolve, sep } from "node:path";

/** The entry point, under `<root>`. */
export const LAYER_ENTRY = "platform/sdk/core/src/desktop/layer.ts";

/** The packages the layer may bundle, which `generated.ts` lays out. */
export const BUNDLED = ["zod", "@cprussin/option-result"] as const;

const HEADER = [
  "// Copyright 2026 Connor Prussin",
  "// SPDX-License-Identifier: MIT",
  "//",
  "// Generated from `platform/sdk/core/src/desktop/layer.ts` by",
  "// `platform/sdk/core/codegen/generate-engine-layer.ts`. Do not edit: change",
  "// the SDK and run `bun run generate` in `platform/sdk/core`.",
  "//",
  "// One expression: the object `{ appDesktop, desktop }`. DomicileShell and",
  "// DomicileApp evaluate it on each page they run a module in.",
  "",
].join("\n");

/** The bundle's closing `export{a as appDesktop,b as desktop};`. */
const EXPORTS = /export\s*\{([^}]*)\};?\s*$/;

/** One binding of that clause: a local name, and the name it exports. */
const BINDING = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/;

/**
 * The clause's bindings as the members of the object the layer returns:
 * exactly `appDesktop` and `desktop`, each bound to a plain name. Anything
 * else, such as a string export name, could carry code into the object.
 */
const layerMembers = (clause: string): string => {
  const members = clause.split(",").map((binding) => {
    const match = BINDING.exec(binding.trim());
    if (match?.[1] === undefined) {
      throw new Error(
        "the layer's bundle exports something other than plain names",
      );
    }
    return { local: match[1], name: match[2] ?? match[1] };
  });
  const names = members.map(({ name }) => name).sort();
  if (names.join(",") !== "appDesktop,desktop") {
    throw new Error("the layer must export exactly appDesktop and desktop");
  }
  return members.map(({ local, name }) => `${name}:${local}`).join(",");
};

/**
 * Throws unless every file the bundle read is under `root`: in the SDK's
 * sources or one of {@link BUNDLED}. A resolver plugin could refuse such an
 * import before it is read, but any plugin changes how Bun's bundler shakes
 * the tree, and so the output; and nothing it read leaves this process but
 * whether the bundle matched, since `generated.ts` reports no bundler output.
 */
const confined = (root: string, inputs: readonly string[]): void => {
  const packages = BUNDLED.map((name) => resolve(root, "node_modules", name));
  const sources = resolve(root, "platform/sdk/core/src");
  for (const input of inputs) {
    // Bun names each input relative to this process's working directory.
    const file = resolve(process.cwd(), input);
    if (
      ![sources, ...packages].some((dir) => file.startsWith(`${dir}${sep}`))
    ) {
      throw new Error(
        "the layer reads a file outside the SDK's sources and the packages it may bundle",
      );
    }
  }
};

/**
 * `source` with each character past ASCII escaped, as the SDK generator
 * does: the engine reads the file as Latin-1.
 */
const ascii = (source: string): string =>
  source.replaceAll(
    /[^\0-\x7f]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** `domicile_layer.js` as `<root>`'s sources make it. */
export const engineLayer = async (rootPath: string): Promise<string> => {
  const root = realpathSync(rootPath);
  const built = await Bun.build({
    entrypoints: [resolve(root, LAYER_ENTRY)],
    format: "esm",
    // Bun's bundler runs a macro's code at bundle time.
    macros: false,
    metafile: true,
    minify: true,
    target: "browser",
  } as Parameters<typeof Bun.build>[0]);
  const [output] = built.outputs;
  if (!built.success || output === undefined) {
    throw new AggregateError(built.logs, "the layer did not bundle");
  }
  confined(
    root,
    Object.keys(
      (built as unknown as { metafile?: { inputs?: Record<string, unknown> } })
        .metafile?.inputs ?? { "": null },
    ),
  );
  const bundle = await output.text();
  const exported = EXPORTS.exec(bundle);
  if (exported?.[1] === undefined) {
    throw new Error("the layer's bundle does not end in its exports");
  }
  const members = layerMembers(exported[1]);
  const body = bundle.slice(0, exported.index);
  return `${HEADER}(()=>{${ascii(body)}return{${members}};})()\n`;
};

if (import.meta.main) {
  const [root, out] = process.argv.slice(2);
  if (root === undefined || out === undefined) {
    process.stderr.write("usage: engine-layer.ts <root> <out>\n");
    process.exit(2);
  }
  await Bun.write(out, await engineLayer(root));
}
