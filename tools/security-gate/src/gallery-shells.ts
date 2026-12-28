import { z } from "zod";

import type { ChangedContent } from "./changed-content";
import type { Finding } from "./finding";
import { hasDuplicateKey } from "./json-keys";

/** The shells in the gallery (`shells/gallery/README.md`). */
export const SHELLS = "shells/gallery/shells.json";

/**
 * Holds a change to the gallery that lets a shell do more than a person has
 * read it for: a new shell, more permissions, another repository, version read
 * or name, or one coming back. People install what the gallery shows, so each
 * is code a stranger wrote that Domicile puts in front of them. Taking a shell
 * down, or a change to its words, goes through: a harmful one must not wait.
 */
export const galleryShellFindings = (
  files: readonly ChangedContent[],
): Finding[] => {
  const shells = files.find(({ path }) => path === SHELLS);
  if (shells?.after === undefined || shells.after === shells.before) {
    return [];
  }
  const after = listed(shells.after);
  if (after === undefined) {
    return [
      {
        path: SHELLS,
        rule: "gallery-shell",
        subject: shells.after,
        why: "The gallery's list can't be read: it isn't JSON, has a key twice, or has a field the gate doesn't know.",
      },
    ];
  }
  // A list before that can't be read is as none: every shell is new.
  const before = listed(shells.before ?? "[]") ?? [];
  return after.flatMap((shell) => {
    const known = before.find((other) => other.package === shell.package);
    const reasons = known === undefined ? [isNew(shell)] : more(known, shell);
    return reasons.length === 0
      ? []
      : [
          {
            path: SHELLS,
            rule: "gallery-shell",
            subject: JSON.stringify({
              after: judged(shell),
              before: known === undefined ? undefined : judged(known),
            }),
            why: `${shell.name} (${shell.package} ${shell.read}, from ${shell.repository}) ${reasons.join("; ")}.`,
          },
        ];
  });
};

/** Strict, so a field added to the listing is judged here before it lands. */
const LISTED = z.array(
  z.strictObject({
    about: z.string(),
    layouts: z.array(z.string()),
    name: z.string(),
    package: z.string(),
    permissions: z.array(z.string()),
    read: z.string(),
    repository: z.string(),
    takenDown: z.string().optional(),
  }),
);

type Shell = z.infer<typeof LISTED>[number];

/** The shells in `text`, or `undefined` for text readers may read apart. */
const listed = (text: string): Shell[] | undefined => {
  try {
    const shells = LISTED.safeParse(JSON.parse(text));
    return shells.success && !hasDuplicateKey(text) ? shells.data : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    } else {
      throw error;
    }
  }
};

/** What an approval of the shell covers: all but its words. */
const judged = ({ about: _about, layouts: _layouts, ...rest }: Shell) => rest;

const isNew = ({ permissions }: Shell): string =>
  `is new, and may ask for: ${permissions.length === 0 ? "nothing" : permissions.join(", ")}`;

const more = (before: Shell, after: Shell): string[] => {
  const added = after.permissions.filter(
    (permission) => !before.permissions.includes(permission),
  );
  return [
    ...(added.length === 0 ? [] : [`may ask for more: ${added.join(", ")}`]),
    ...(after.repository === before.repository
      ? []
      : [`moves from ${before.repository}`]),
    ...(after.read === before.read
      ? []
      : [`was read at ${before.read} before`]),
    ...(after.name === before.name ? [] : [`was named ${before.name}`]),
    ...(before.takenDown !== undefined && after.takenDown === undefined
      ? [`comes back after it was taken down: ${before.takenDown}`]
      : []),
  ];
};
