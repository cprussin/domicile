/**
 * What each package's code uses (./capabilities), as its policy lists it, and
 * the gate's findings for a line that uses something its package's policy
 * does not list.
 */
import type { AddedLine } from "./added-line";
import type { List } from "./capabilities";
import { byFile, inPackage, LISTS, packageOf, usesOf } from "./capabilities";
import type { Finding } from "./finding";
import type { ListEntry, PackagePolicy, Policy } from "./policy";

/** One package's uses, as its policy holds them. */
export type PackageUses = {
  -readonly [K in List]?: Record<string, ListEntry>;
} & { network?: string };

const byKey = <T>([a]: [string, T], [b]: [string, T]): number =>
  a < b ? -1 : 1;

/**
 * Each package's uses in `lines` (every line of the tree), as its policy
 * holds them, with each why taken from `listed`. A new one's why is empty,
 * which the tree test refuses until someone writes it.
 */
export const useMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
  listed: Policy = {},
): Record<string, PackageUses> => {
  // Package, then list, then entry, then file, then the lines using it there.
  const used = new Map<string, Map<List, Map<string, Map<string, number>>>>();
  const network = new Set<string>();
  for (const { line, path } of lines) {
    for (const use of usesOf(path, line)) {
      const root = packageOf(path, roots);
      if (use.key === "network") {
        network.add(root);
      } else {
        const lists = used.get(root) ?? new Map();
        const entries = lists.get(use.key) ?? new Map();
        const files = entries.get(use.entry) ?? new Map<string, number>();
        const file = inPackage(path, root);
        files.set(file, (files.get(file) ?? 0) + 1);
        used.set(root, lists.set(use.key, entries.set(use.entry, files)));
      }
    }
  }
  return Object.fromEntries(
    [...new Set([...used.keys(), ...network])].sort().map((root) => {
      const uses: PackageUses = {};
      for (const key of LISTS) {
        const entries = used.get(root)?.get(key);
        if (entries !== undefined) {
          uses[key] = Object.fromEntries(
            [...entries].sort(byKey).map(([entry, files]) => [
              entry,
              {
                why: listed[root]?.[key]?.[entry]?.why ?? "",
                ...(byFile(key, entry)
                  ? { files: Object.fromEntries([...files].sort(byKey)) }
                  : {}),
              },
            ]),
          );
        }
      }
      if (network.has(root)) {
        uses.network = listed[root]?.network ?? "";
      }
      return [root, uses];
    }),
  );
};

/** The finding's rule for each list, and what its entries are called. */
const RULES: Readonly<
  Record<List | "network", { readonly rule: string; readonly thing: string }>
> = {
  env: { rule: "new-env", thing: "environment variable" },
  eval: { rule: "new-eval", thing: "call that runs code from a string" },
  globals: { rule: "new-global", thing: "global reached by a computed name" },
  network: { rule: "new-network", thing: "use of the network" },
  programs: { rule: "new-program", thing: "program" },
};

/** Whether `policy` lists `use` for the file at `path`, in package `root`. */
const lists = (
  policy: PackagePolicy | undefined,
  use: ReturnType<typeof usesOf>[number],
  file: string,
): boolean => {
  if (use.key === "network") {
    return policy?.network !== undefined;
  } else {
    const entry = policy?.[use.key]?.[use.entry];
    return byFile(use.key, use.entry)
      ? entry?.files?.[file] !== undefined
      : entry !== undefined;
  }
};

/**
 * Flags each added line that uses what `policy` doesn't list for its package
 * or, for an entry listed by file, for its file: once per file and use. A
 * further use in a file already listed changes that file's count in the
 * policy, which is itself held, and the tree test holds the counts to the code.
 */
export const useFindings = (
  added: readonly AddedLine[],
  roots: readonly string[],
  policy: Policy,
): Finding[] => {
  const seen = new Set<string>();
  return added.flatMap(({ line, path }) => {
    const root = packageOf(path, roots);
    return usesOf(path, line)
      .filter((use) => !lists(policy[root], use, inPackage(path, root)))
      .flatMap((use): Finding[] => {
        const entry = use.key === "network" ? "" : use.entry;
        const key = `${path}\0${use.key}\0${entry}`;
        if (seen.has(key)) {
          return [];
        }
        seen.add(key);
        const { rule, thing } = RULES[use.key];
        const what =
          use.key === "network"
            ? "uses the network"
            : `uses the ${thing} ${entry === "{}" ? "named at run time" : `\`${entry}\``}`;
        return [
          {
            path,
            rule,
            subject: `${root} ${use.key} ${entry}`,
            why: `${path} ${what}, which ${root}'s policy does not list${use.key !== "network" && byFile(use.key, use.entry) ? " for this file" : ""}.`,
          },
        ];
      });
  });
};
