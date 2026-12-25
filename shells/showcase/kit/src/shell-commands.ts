// A shell's keys, and `domicile send-shell`, as one stream of its commands.

import type { Result } from "@cprussin/option-result";
import type { KeyBinding } from "@domicile-desktop/sdk/bind-keys";
import { bindKeys } from "@domicile-desktop/sdk/bind-keys";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import type { ShellCommandHelp } from "@domicile-desktop/sdk/shell-command";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useEffect, useEffectEvent, useRef } from "react";
import { flushSync } from "react-dom";

import { useDesk } from "./desk";
import type { OpenWindow } from "./open-window";

type Commands<T extends object> = {
  /** Constants, all three. */
  keys: ShellKeybindings;
  help: readonly ShellCommandHelp[];
  parse: (words: readonly string[]) => Result<T, string>;
  /** `window` is the one named, or the one the user is in. */
  run: (command: T, window: OpenWindow | undefined) => void;
  onMode?: ((mode: string) => void) | undefined;
};

/**
 * Answers with what switches the binding mode. While the desktop is locked,
 * only `volume` runs.
 */
export const useShellCommands = <T extends object>({
  help,
  keys,
  onMode,
  parse,
  run,
}: Commands<T>): ((mode: string) => void) => {
  const domicile = useDomicile();
  const { active, windows } = useDesk();
  const binding = useRef<KeyBinding | undefined>(undefined);

  const command = useEffectEvent(
    (words: readonly string[], named: string | undefined) =>
      parse(words).map((asked) => {
        if (domicile.session.locked !== true || words[0] === "volume") {
          // Drawn at once, so the keys typed next go where it put the keyboard.
          flushSync(() => {
            run(
              asked,
              named === undefined
                ? active
                : windows.find(({ ref }) => ref === named),
            );
          });
        }
        return "ran" as const;
      }),
  );
  const changed = useEffectEvent((mode: string) => {
    onMode?.(mode);
  });

  useEffect(() => {
    const bound = bindKeys(domicile, keys, {
      commands: help,
      onCommand: (words, window) => command(words, window),
      onModeChanged: (mode) => {
        changed(mode);
      },
    });
    binding.current = bound;
    return () => {
      bound.unbind();
    };
  }, [domicile, help, keys]);

  return (mode) => {
    binding.current?.setMode(mode);
  };
};
