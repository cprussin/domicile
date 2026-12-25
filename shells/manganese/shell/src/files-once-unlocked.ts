import type { Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

type Reads = Pick<Files, "read" | "readDir" | "stat" | "watch">;
type Locking = Pick<Session, "locked" | "on">;

/**
 * The desktop's file reads and watches, each one refused by the lock made again once the
 * desktop unlocks. For what a shell started on a locked desktop reads once.
 */
export const filesOnceUnlocked = ({
  files,
  session,
}: {
  readonly files: Reads;
  readonly session: Locking;
}): Reads => ({
  read: (path, range) => onceUnlocked(session, () => files.read(path, range)),
  readDir: (path) => onceUnlocked(session, () => files.readDir(path)),
  stat: (path) => onceUnlocked(session, () => files.stat(path)),
  watch: (path) => onceUnlocked(session, () => files.watch(path)),
});

/** What `read` answers, asked again on each unlock while the lock refuses it. */
const onceUnlocked = async <T extends NonNullable<unknown>>(
  session: Locking,
  read: () => Promise<Result<T, SystemError>>,
): Promise<Result<T, SystemError>> => {
  const answer = await read();
  const refused = answer.match({
    Err: ({ kind }) => kind === SystemErrorKind.Locked,
    Ok: () => false,
  });
  if (refused) {
    await unlocked(session);
    return onceUnlocked(session, read);
  } else {
    return answer;
  }
};

/**
 * Settles at the next unlock. A refusal arrives before the unlock after it, so
 * an unlock is never missed, even when this page hasn't heard of the lock yet.
 */
const unlocked = (session: Locking): Promise<void> =>
  new Promise((resolve) => {
    const stop = session.on("lockchange", () => {
      if (session.locked === false) {
        stop();
        resolve();
      }
    });
  });
