// Idle and lock. See docs/SHELL-IDLE-AND-LOCK.md.

import type { DomicileHost } from "../domicile-host";
import type { On } from "./subscribe";
import { hostEvent, on } from "./subscribe";
import type { System } from "./system-calls";

export type SessionListeners = {
  idlechange: () => void;
  lockchange: () => void;
  /** After a refusal it fires after `lockchange`. */
  passphrasechange: () => void;
};

export type Session = {
  /** `undefined` until the compositor says. */
  readonly idle: boolean | undefined;
  /** `undefined` until the compositor says. */
  readonly locked: boolean | undefined;
  /**
   * How many characters are typed at a locked desk. Domicile takes the keys
   * that type and keeps the characters to itself.
   */
  readonly passphraseLength: number;
  /** Whether a passphrase is being checked. Keys typed meanwhile are dropped. */
  readonly checkingPassphrase: boolean;
  /** Lock the desk now; answered with `lockchange` once it shut. */
  lock: () => void;
  /**
   * Offer what is typed at a locked desk, as Enter does; answered with
   * `lockchange`, `locked` still `true` when it was refused. Clear a lock
   * screen when `locked` is `false`, never on its own check.
   *
   * Pass `passphrase` only from an on-screen keyboard the shell draws: it is
   * offered in place of what is typed.
   */
  unlock: (passphrase?: string) => void;
  /**
   * Hear `true` once nobody has been at the desk for `seconds`, at least 1, and
   * `false` on the next input. Idle inhibitors hold it off as they hold off
   * blanking. Allowed while the desktop is locked.
   */
  idleAfter: System["idleAfter"];
  /**
   * As {@link Session.idleAfter}, `seconds` before the screens blank, to dim or
   * count down. Silent when the screens never blank, or blank sooner.
   */
  idleBeforeBlanking: System["idleBeforeBlanking"];
  /**
   * Hear what holds the desktop awake, at once and on each change: the app IDs
   * of the windows and applications whose idle inhibitors keep the screens from
   * blanking, to name with `apps.names`. The shell's own hold through the portal
   * is `"domicile"`. Allowed while the desktop is locked.
   */
  idleHolds: System["idleHolds"];
  /**
   * Hear why each passphrase sent with {@link Session.unlock} did not open the
   * desk. Every page listening hears every refusal.
   */
  unlockRefusals: System["unlockRefusals"];
  on: On<SessionListeners>;
};

export type SessionHost = Pick<
  DomicileHost,
  | "addEventListener"
  | "checkingPassphrase"
  | "idle"
  | "lock"
  | "locked"
  | "passphraseLength"
  | "removeEventListener"
  | "unlock"
  | "unlockTyped"
>;

export const session = (
  host: SessionHost,
  calls: Pick<
    System,
    "idleAfter" | "idleBeforeBlanking" | "idleHolds" | "unlockRefusals"
  >,
): Session => ({
  get checkingPassphrase() {
    return host.checkingPassphrase;
  },
  get idle() {
    return host.idle ?? undefined;
  },
  idleAfter: (seconds) => calls.idleAfter(seconds),
  idleBeforeBlanking: (seconds) => calls.idleBeforeBlanking(seconds),
  idleHolds: () => calls.idleHolds(),
  lock: () => {
    host.lock();
  },
  get locked() {
    return host.locked ?? undefined;
  },
  on: on<SessionListeners>({
    idlechange: (listener) => hostEvent(host, "idlechanged", () => listener()),
    lockchange: (listener) =>
      hostEvent(host, "lockedchanged", () => listener()),
    passphrasechange: (listener) =>
      hostEvent(host, "passphrasechanged", () => listener()),
  }),
  get passphraseLength() {
    return host.passphraseLength;
  },
  unlock: (passphrase) => {
    if (passphrase === undefined) {
      host.unlockTyped();
    } else {
      host.unlock(passphrase);
    }
  },
  unlockRefusals: () => calls.unlockRefusals(),
});

/**
 * `start`, begun again each time the desktop unlocks.
 *
 * The compositor refuses most calls while the desktop is locked
 * (docs/LOCK.md), and a watch whose call was refused does not ask again.
 */
export const watchAcrossLocks =
  <T>(
    domicile: { readonly session: Pick<Session, "locked" | "on"> },
    start: (onValue: (value: T) => void) => () => void,
  ) =>
  (onValue: (value: T) => void): (() => void) => {
    const watch = { locked: false, stop: start(onValue) };
    const { session } = domicile;
    const changed = () => {
      // `undefined` until the compositor says.
      const { locked } = session;
      if (locked !== undefined) {
        if (watch.locked && !locked) {
          watch.stop();
          watch.stop = start(onValue);
        }
        watch.locked = locked;
      }
    };
    changed();
    const stopHearing = session.on("lockchange", changed);
    return () => {
      stopHearing();
      watch.stop();
    };
  };
