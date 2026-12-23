import { z } from "zod";

/**
 * What `failure` says went wrong, and where, as `<file>:<line>: <why>`. `file`
 * is for one from text Bun wasn't given the file of.
 *
 * Bun reports a bundle's errors as one that holds them, whose own message is
 * only "Bundle failed".
 */
export const reasonFor = (failure: unknown, file?: string): string => {
  if (failure instanceof AggregateError && failure.errors.length > 0) {
    return failure.errors.map((one) => reasonFor(one, file)).join("\n");
  } else if (failure instanceof Error) {
    const { success, data } = located.safeParse(failure);
    return success
      ? `${file ?? data.position.file}:${data.position.line}: ${failure.message}`
      : failure.message;
  } else {
    return String(failure);
  }
};

const located = z.object({
  position: z.object({ file: z.string(), line: z.number() }),
});
