import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { eachOf } from "@domicile-desktop/sdk/streams";
import type {
  UnlockRefusal,
  UnlockRefused,
} from "@domicile-desktop/sdk/system";
import { WatchState } from "@domicile-desktop/sdk/system";
import { watchHost } from "@domicile-desktop/sdk-react/watch-host";
import { useCallback, useEffect, useState } from "react";
import { uptime } from "./uptime";

const log = logger("lock");

/** Why the compositor last refused a passphrase, and when it takes another. */
export type Refused = {
  refusal: UnlockRefusal;
  /** When, on `uptime`, the compositor starts taking passphrases again. */
  retryAt: number;
};

/** The desktop's lock state, as the compositor last reported it. */
type LockState = {
  /** Whether the desktop is locked. */
  locked: boolean;
  /** Whether a passphrase is awaiting the compositor's answer. */
  checking: boolean;
  /** How many characters are typed. What they are stays in Domicile. */
  typed: number;
  /**
   * How many passphrases the compositor has refused since the desk locked. A
   * count, not a flag, so repeated refusals each register as a change.
   */
  refusals: number;
  /** The last refusal since the desk locked. */
  refused: Refused | undefined;
};

/**
 * Whether the desktop is locked, how much of a passphrase is typed, and a way to
 * submit it.
 *
 * The compositor owns the lock and pushes its state; this hook only mirrors it.
 * There is no local setter, so a page reload or engine restart cannot unlock
 * the desktop. See docs/LOCK.md.
 *
 * Starts `false` until the compositor has said. It sends the state during the
 * handshake, and starting `true` would flash the lock screen on every connect,
 * including on desktops with no passphrase configured.
 *
 * A refusal arrives as `locked: true` while a passphrase is pending. That is
 * how it is told apart from the message that locked the desktop. Why it was
 * refused arrives just before, from the compositor's `unlockRefusals`.
 */
export const useLocked = (
  domicile: Pick<Domicile, "session">,
  now: typeof uptime = uptime,
): LockState & { unlock: () => void } => {
  // Read now rather than in the effect below, which runs after a first frame
  // that would show a locked desk's windows.
  const [state, setState] = useState<LockState>(() => ({
    checking: false,
    locked: domicile.session.locked ?? false,
    refusals: 0,
    refused: undefined,
    typed: 0,
  }));

  // The engine sends `lockedchanged` on every answer, not only on a change: a
  // refusal leaves the desk locked.
  useEffect(() => {
    const { session } = domicile;
    return watchHost(
      (changed) => session.on("lockchange", changed),
      () => session.locked,
      (locked) => {
        setState((was) => ({
          ...was,
          checking: false,
          locked,
          refusals: refusalsAfter(was, locked),
          refused: locked ? was.refused : undefined,
        }));
      },
    );
  }, [domicile]);

  // After `lockchange`, so a refusal finds the check still under way.
  useEffect(() => {
    const { session } = domicile;
    return watchHost(
      (changed) => session.on("passphrasechange", changed),
      () => ({
        checking: session.checkingPassphrase,
        typed: session.passphraseLength,
      }),
      (passphrase) => {
        setState((was) => ({ ...was, ...passphrase }));
      },
    );
  }, [domicile]);

  useEffect(
    () =>
      hearRefusals(domicile, ({ refusal, retryInMs }) => {
        setState((was) => ({
          ...was,
          refused: { refusal, retryAt: now() + retryInMs },
        }));
      }),
    [domicile, now],
  );

  const unlock = useCallback(() => {
    domicile.session.unlock();
  }, [domicile]);

  return { ...state, unlock };
};

/**
 * The refusal count after the compositor says `locked`. Unlocking resets it,
 * so the next lock does not start shaken.
 */
const refusalsAfter = (was: LockState, locked: boolean): number => {
  if (locked) {
    return was.checking ? was.refusals + 1 : was.refusals;
  } else {
    return 0;
  }
};

/**
 * Call `onRefused` with each refusal the compositor sends, and return a
 * function that stops listening. A stop before listening starts ends it once
 * it does.
 */
const hearRefusals = (
  domicile: Pick<Domicile, "session">,
  onRefused: (refused: UnlockRefused) => void,
): (() => void) => {
  const watch = new WatchState<UnlockRefused>();
  domicile.session
    .unlockRefusals()
    .then((result) => {
      result.match({
        Err: reportToConsole,
        Ok: (listening) => {
          watch.listen(listening);
          eachOf(listening.items, onRefused).catch(reportToConsole);
        },
      });
    })
    .catch(reportToConsole);
  return () => {
    watch.stop();
  };
};

/** Log that the lock screen cannot say why a passphrase was refused. */
const reportToConsole = (error: unknown): void => {
  log.error("this page cannot hear why a passphrase was refused", error);
};
