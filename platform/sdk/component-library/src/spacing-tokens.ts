// Shrinks the tokens module Panda generates. Every package that calls `token`
// bundles its own copy, and the spacing scale's steps are over 700 KB of each.

import type { PandaPlugin } from "@pandacss/dev";

import { spacing } from "./spacing";

const TOKENS_MODULE = /(?:^|\/)tokens\/index\.js$/u;

/**
 * Drops the spacing scale's steps from the generated tokens module's tables
 * and has its lookups work them out with `spacingToken`.
 */
export const spacingTokens: PandaPlugin = {
  hooks: {
    "codegen:prepare": ({ artifacts }) =>
      artifacts.map((artifact) => ({
        ...artifact,
        files: artifact.files.map((file) =>
          TOKENS_MODULE.test(file.path)
            ? { ...file, code: withoutSteps(file.code) }
            : file,
        ),
      })),
  },
  name: "domicile-spacing-tokens",
};

/** The two tables, each on a line of its own. */
const TABLES = /^const (?<name>tokens|tokenVars) = (?<table>\{.*\});?$/gmu;

/** A lookup in either table. */
const LOOKUPS = /\b(?<name>tokens|tokenVars)\[path\]/gu;

/** A step's name in either table, such as `spacing.-2.5`. */
const STEP = /^(?:sizes|spacing)\.(?<sign>-?)(?<step>\d+(?:\.\d+)?)$/u;

/**
 * `code` without the steps. Throws if Panda writes the module another way than
 * this reads it. A config that doesn't hash its custom properties names them
 * another way than `spacingToken` does, so its module stays whole.
 */
const withoutSteps = (code: string): string => {
  const tables = [...code.matchAll(TABLES)].map(({ groups }) => groups?.name);
  const lookups = [...code.matchAll(LOOKUPS)].map(({ groups }) => groups?.name);
  if (code.includes('"var(--sizes-')) {
    return code;
  } else if (
    tables.join() !== "tokens,tokenVars" ||
    !lookups.includes("tokens") ||
    !lookups.includes("tokenVars")
  ) {
    throw new Error(
      `the generated tokens module has tables ${tables.join()} and lookups ${lookups.join()}: spacing-tokens.ts reads tokens and tokenVars`,
    );
  } else {
    return [
      'import { spacingToken } from "@domicile-desktop/sdk-component-library/spacing";',
      'import { toHash } from "../helpers";',
      code
        .replace(LOOKUPS, "$<name>At(path)")
        .replace(
          TABLES,
          (_, name: string, table: string) =>
            `const ${name} = ${JSON.stringify(trimmed(table))}`,
        ),
      "const tokensAt = (path) => tokens[path] ?? spacingToken(path, toHash)?.value",
      "const tokenVarsAt = (path) => tokenVars[path] ?? spacingToken(path, toHash)?.variable",
      "",
    ].join("\n");
  }
};

/** `table` without the steps a config gives no value of its own. */
const trimmed = (table: string): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(JSON.parse(table)).filter(
      ([path, value]) => !isDerived(path, value),
    ),
  );

/** Whether `spacingToken` gives `value`, or its property, for `path`. */
const isDerived = (path: string, value: unknown): boolean => {
  const { sign, step } = STEP.exec(path)?.groups ?? {};
  return (
    step !== undefined &&
    typeof value === "string" &&
    (value === spacing(Number(step)) ||
      /^var\(--\w+\)$/u.test(value) ||
      (sign === "-" && /^calc\(var\(--\w+\) \* -1\)$/u.test(value)))
  );
};
