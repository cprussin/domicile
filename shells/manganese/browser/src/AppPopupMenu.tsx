import type { AppMenuEntry } from "@domicile-desktop/sdk/app-menu";
import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";
import { useRef, useState } from "react";

import { AgentMenu, AgentMenuEntries } from "./AgentMenu";
import { AppMenuEntries } from "./AppMenuBar";

type Props = {
  entries: readonly AppMenuEntry[];
  /** Where it goes, in the viewport's CSS pixels. */
  at: { x: number; y: number };
  /** The entry chosen, or 0 once it is put away with none. Called once. */
  onAnswer: (command: number) => void;
};

/**
 * An Electron app's popup menu (`Menu.popup`), such as one its menu button
 * opens, drawn with the shell's menus. See "Menu bars" in
 * docs/SHELL-BROWSER-WINDOWS.md.
 */
export const AppPopupMenu = ({ at, entries, onAnswer }: Props) => {
  const { answer, open, putAway } = useAnswer(onAnswer);
  return (
    <ContextMenu
      at={at}
      label="Application"
      onOpenChange={(opening) => {
        if (!opening) {
          putAway();
        }
      }}
      open={open}
    >
      <AppMenuEntries entries={entries} onChoose={answer} />
    </ContextMenu>
  );
};

/**
 * {@link AppPopupMenu} for a window the user isn't in. `at` is from the page's
 * top left. See `AgentMenu`.
 */
export const AgentAppPopupMenu = ({ at, entries, onAnswer }: Props) => {
  const { answer, open, putAway } = useAnswer(onAnswer);
  return open ? (
    <AgentMenu at={at} label="Application" onClose={putAway}>
      <AgentMenuEntries entries={entries} onChoose={answer} />
    </AgentMenu>
  ) : undefined;
};

/** Whether the menu is open, and how its one answer is given. */
const useAnswer = (onAnswer: (command: number) => void) => {
  // A choice closes the menu too, and the app hears only the choice.
  const answered = useRef(false);
  const [open, setOpen] = useState(true);
  const answer = (command: number) => {
    if (!answered.current) {
      answered.current = true;
      onAnswer(command);
    }
  };
  const putAway = () => {
    setOpen(false);
    answer(0);
  };
  return { answer, open, putAway };
};
