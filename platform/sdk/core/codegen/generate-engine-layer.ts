// Bundles `src/desktop/layer.ts` into the engine as `domicile_layer.js`, the
// script the engine evaluates to build the `Domicile` it hands a shell's
// `Shell`, and the `AppDomicile` it hands an app's `main`.
//
//   bun run generate              # in platform/sdk/core
//   bun codegen/generate-engine-layer.ts <path>   # somewhere else
//
// `platform/core/engine/tests/test-engine-layer-is-the-sdks.sh` checks the
// file is current.

import { writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "../../../..");
const ENTRY = path.join(ROOT, "platform/sdk/core/src/desktop/layer.ts");
const TARGET = path.join(
  ROOT,
  "platform/core/engine/src/third_party/blink/renderer/modules/domicile/domicile_layer.js",
);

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

/** `layer.ts`, minified, as one ASCII expression. */
export const engineLayer = async (): Promise<string> => {
  const built = await Bun.build({
    entrypoints: [ENTRY],
    format: "esm",
    minify: true,
    target: "browser",
  });
  const [output] = built.outputs;
  if (!built.success || output === undefined) {
    throw new AggregateError(built.logs, "the layer did not bundle");
  }
  const bundle = await output.text();
  const exported = EXPORTS.exec(bundle);
  if (exported?.[1] === undefined) {
    throw new Error("the layer's bundle does not end in its exports");
  }
  const members = layerMembers(exported[1]);
  const body = bundle.slice(0, exported.index);
  return `${HEADER}(()=>{${ascii(body)}return{${members}};})()\n`;
};

/**
 * `source` with each character past ASCII escaped. The engine reads the file
 * as Latin-1, and `\u` escapes mean the same in strings, regular expressions
 * and identifiers.
 */
const ascii = (source: string): string =>
  // Without the `u` flag each UTF-16 unit matches alone, so a character past
  // the BMP becomes its surrogate pair, which every context reads as one.
  source.replaceAll(
    /[^\0-\x7f]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

if (import.meta.main) {
  writeFileSync(process.argv[2] ?? TARGET, await engineLayer());
}
