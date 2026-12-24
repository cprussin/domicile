import type { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { WindowKind } from "@domicile-desktop/manganese-window-management/window";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useEffectEvent } from "react";

import type { PasswordManager } from "./password-manager";
import { passwordManagersOf } from "./password-manager";
import type { Logins } from "./useLogins";
import { AskStage } from "./useLogins";

const log = logger("logins");

/**
 * Has the password managers' own keys fill the login of `active`, when it is an
 * app. The engine runs them itself in a browser window, and in the panel,
 * whose form is a page too.
 */
export const useLoginKeys = (
  { extensions, keyboard }: Pick<Domicile, "extensions" | "keyboard">,
  { asking, toggle }: Pick<Logins, "asking" | "toggle">,
  {
    active,
    behindPanel,
  }: {
    active: ShellWindow | undefined;
    /** Whether one of the shell's own panels has the keyboard. */
    behindPanel: boolean;
  },
): void => {
  const inApp =
    active !== undefined &&
    (active.kind === WindowKind.App || active.isApp) &&
    (asking === undefined ? !behindPanel : asking.stage === AskStage.Quiet);

  const press = useEffectEvent((manager: PasswordManager) => {
    toggle(manager);
  });

  useEffect(() => {
    if (inApp) {
      let grabbed = grabKeys(keyboard, extensions.commands);
      const stops = [
        extensions.on("commands", () => {
          ungrabKeys(keyboard, grabbed);
          grabbed = grabKeys(keyboard, extensions.commands);
        }),
        keyboard.on("shortcut", ({ chord }) => {
          const manager = grabbed.get(chord);
          if (manager !== undefined) {
            press(manager);
          }
        }),
      ];
      return () => {
        for (const stop of stops) {
          stop();
        }
        ungrabKeys(keyboard, grabbed);
      };
    } else {
      return undefined;
    }
  }, [extensions, inApp, keyboard]);
};

/** Takes the managers' keys. The first of two with the same keys has them. */
const grabKeys = (
  keyboard: Pick<Domicile["keyboard"], "grab">,
  commands: Domicile["extensions"]["commands"],
): ReadonlyMap<string, PasswordManager> => {
  const grabbed = new Map<string, PasswordManager>();
  for (const manager of passwordManagersOf(commands)) {
    const { chord } = manager;
    if (chord !== undefined && !grabbed.has(chord)) {
      try {
        keyboard.grab(chord);
        grabbed.set(chord, manager);
      } catch (error: unknown) {
        // A key the keyboard's layout can't type.
        log.warn(`could not take ${chord}:`, error);
      }
    }
  }
  return grabbed;
};

const ungrabKeys = (
  keyboard: Pick<Domicile["keyboard"], "ungrab">,
  grabbed: ReadonlyMap<string, PasswordManager>,
): void => {
  for (const chord of grabbed.keys()) {
    keyboard.ungrab(chord);
  }
};
