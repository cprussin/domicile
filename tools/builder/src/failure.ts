import { stripVTControlCharacters } from "node:util";

import { z } from "zod";

/**
 * What `failure` says went wrong, and where, as `<file>:<line>: <why>`. `file`
 * is for one from text Bun wasn't given the file of.
 *
 * Bun reports a bundle's errors as one that holds them, whose own message is
 * only "Bundle failed". Vite colors its own when run from a terminal, and the
 * splash would show the codes. The sandbox wraps what a module threw as it
 * loaded, once for each module that imported it.
 *
 * Vite's error for a build holds each plugin's too, and its message has their
 * stacks. A plugin of Domicile's says all there is to say.
 */
export const reasonFor = (failure: unknown, file?: string): string => {
  if (failure instanceof AggregateError && failure.errors.length > 0) {
    return failure.errors.map((one) => reasonFor(one, file)).join("\n");
  } else if (failure instanceof Error) {
    const ours = fromOurPlugins.safeParse(failure);
    const placed = located.safeParse(failure);
    if (ours.success) {
      return ours.data.errors.map(({ message }) => message).join("\n");
    } else if (placed.success) {
      const { position } = placed.data;
      return `${file ?? position.file}:${position.line}: ${failure.message}`;
    } else {
      return stripVTControlCharacters(failure.message).replace(WRAPPED, "");
    }
  } else {
    return String(failure);
  }
};

/** What comes before why a module failed: this program's name, or the sandbox's. */
const WRAPPED =
  /^(?:domicile-builder: |Failed to load module "[^"]*" in package "[^"]*" \(\d+ underlying failures: )+/;

const fromOurPlugins = z.object({
  errors: z
    .array(
      z.object({
        message: z.string(),
        plugin: z.string().startsWith("domicile:"),
      }),
    )
    .nonempty(),
});

const located = z.object({
  position: z.object({ file: z.string(), line: z.number() }),
});
