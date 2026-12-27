// The passphrase form of a locked desk in plain elements, for a shell's
// stylesheet to dress. The compositor holds the lock and checks the
// passphrase. Domicile takes what is typed, and a shell hears only how much
// there is.

import { useLocked } from "@domicile-desktop/manganese-lock/useLocked";
import { UnlockRefusal } from "@domicile-desktop/sdk/system";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useEffect, useRef } from "react";

/** The form while the desk is locked, and nothing otherwise. */
export const LockForm = () => {
  const { checking, locked, refusals, refused, typed, unlock } = useLocked(
    useDomicile(),
  );
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (locked) {
      field.current?.focus();
    }
  }, [locked]);
  return locked ? (
    <form
      data-lock=""
      onSubmit={(event) => {
        event.preventDefault();
        if (!checking) {
          unlock();
        }
      }}
    >
      <label>
        Passphrase
        <input
          autoComplete="off"
          // Nothing else on a locked desk takes keys.
          onBlur={(event) => {
            event.target.focus();
          }}
          // Domicile takes the keys.
          readOnly
          ref={field}
          type="password"
          value={"•".repeat(typed)}
        />
      </label>
      <p role="status">{statusText(checking, refusals, refused?.refusal)}</p>
    </form>
  ) : undefined;
};

const statusText = (
  checking: boolean,
  refusals: number,
  refusal: UnlockRefusal | undefined,
): string => {
  if (checking) {
    return "Checking…";
  } else if (refusals === 0) {
    return "";
  } else {
    switch (refusal) {
      case undefined:
      case UnlockRefusal.WrongPassphrase: {
        return "Wrong passphrase";
      }
      case UnlockRefusal.Unverifiable: {
        return "This desktop could not check the passphrase";
      }
      case UnlockRefusal.TooSoon: {
        return "Too many tries. Wait a moment";
      }
    }
  }
};
