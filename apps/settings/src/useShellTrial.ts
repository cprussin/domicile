import { useCallback, useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { SettingsHost, ShellTrial } from "./host";

type Asked = "back" | "manganese" | "try" | { made: string };

/**
 * The desktop's shell and what changes it. `busy` is the change under way:
 * building a shell can take a minute, and one the user never ran waits for
 * their answer.
 */
export const useShellTrial = (host: SettingsHost, report: Report) => {
  const [trial, setTrial] = useState<ShellTrial | undefined>(undefined);
  const [busy, setBusy] = useState<Asked | undefined>(undefined);

  // The trial ends on the desktop's own card, which takes the focus.
  useEffect(() => {
    const read = () => {
      host
        .shellTrial()
        .then(setTrial, report("Couldn't read which shell is running"));
    };
    read();
    window.addEventListener("focus", read);
    return () => {
      window.removeEventListener("focus", read);
    };
  }, [host, report]);

  const change = useCallback(
    (asked: Asked, title: string, next: () => Promise<ShellTrial>) => {
      setBusy(asked);
      next()
        .then(setTrial, report(title))
        .finally(() => {
          setBusy(undefined);
        });
    },
    [report],
  );

  return {
    busy,
    goBack: () => {
      change("back", "Couldn't go back", host.leaveShell);
    },
    trial,
    tryMade: (name: string) => {
      change({ made: name }, "Couldn't switch to this desktop", () =>
        host.tryMadeDesktop(name),
      );
    },
    tryShell: (name: string, version: string) => {
      change("try", "Couldn't try this shell", () =>
        host.tryShell(name, version),
      );
    },
    useManganese: () => {
      change("manganese", "Couldn't switch to Manganese", host.useManganese);
    },
  };
};

/** What {@link useShellTrial} gives. */
export type Trying = ReturnType<typeof useShellTrial>;
