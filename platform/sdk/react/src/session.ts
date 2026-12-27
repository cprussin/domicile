import { useDomicile } from "./domicile-provider";
import { useWatch } from "./use-watch";

/** Whether the user stepped away, or `undefined` until the compositor says. */
export const useIdle = (): boolean | undefined => {
  const { session } = useDomicile();
  return useWatch(session, "idlechange", () => session.idle);
};

/** Whether the desk is locked, or `undefined` until the compositor says. */
export const useLocked = (): boolean | undefined => {
  const { session } = useDomicile();
  return useWatch(session, "lockchange", () => session.locked);
};

/** What is typed at a locked desk, as far as a page may know it. */
export type TypedPassphrase = {
  /** Whether it is being checked. Keys typed meanwhile are dropped. */
  checking: boolean;
  /** How many characters. */
  length: number;
};

/** What a lock screen draws of the passphrase Domicile is taking. */
export const usePassphrase = (): TypedPassphrase => {
  const { session } = useDomicile();
  const checking = useWatch(
    session,
    "passphrasechange",
    () => session.checkingPassphrase,
  );
  const length = useWatch(
    session,
    "passphrasechange",
    () => session.passphraseLength,
  );
  return { checking, length };
};
