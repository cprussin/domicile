import type { runCommand } from "./run-command";

/** Each blob tracked at `commit`, by path. */
export const blobsAt = async (
  commit: string,
  run: typeof runCommand,
): Promise<Map<string, string>> =>
  new Map(
    (await run(["git", "ls-tree", "-r", "-z", commit]))
      .split("\0")
      .flatMap((entry) => {
        const match = /^\d+ blob ([0-9a-f]+)\t(.*)$/su.exec(entry);
        const [, blob, path] = match ?? [];
        return blob === undefined || path === undefined
          ? []
          : [[path, blob] as const];
      }),
  );
