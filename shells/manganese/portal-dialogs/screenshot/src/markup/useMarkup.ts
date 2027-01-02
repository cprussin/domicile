import { shortcutKey } from "@domicile-desktop/sdk/shortcut-key";
import { useCallback, useEffect, useState } from "react";

import type { Mark, Marking, Tool } from "./marks";
import { marked, NO_MARKS, redone, undone } from "./marks";

/** The colors marks are drawn in; the first is the one picked at first. */
export const COLORS = [
  { label: "Red", swatch: "#ef4444" },
  { label: "Yellow", swatch: "#facc15" },
  { label: "Green", swatch: "#22c55e" },
  { label: "Blue", swatch: "#3b82f6" },
  { label: "White", swatch: "#ffffff" },
] as const;

/** What a screenshot is being marked up with, and the marks drawn. */
export type Markup = ReturnType<typeof useMarkup>;

/**
 * The tool and color picked, no tool at first, and the marks drawn on
 * `picture`, by its name: each picture keeps its own. While `active`, Ctrl+Z
 * undoes and Ctrl+Shift+Z redoes.
 */
export const useMarkup = (picture: string, active: boolean) => {
  const [tool, setTool] = useState<Tool | undefined>(undefined);
  const [color, setColor] = useState<string>(COLORS[0].swatch);
  const [markings, setMarkings] = useState<ReadonlyMap<string, Marking>>(
    new Map(),
  );
  const setMarking = useCallback(
    (change: (before: Marking) => Marking) => {
      setMarkings((before) =>
        new Map(before).set(picture, change(before.get(picture) ?? NO_MARKS)),
      );
    },
    [picture],
  );
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        shortcutKey(event).toLowerCase() === "z"
      ) {
        event.preventDefault();
        setMarking(event.shiftKey ? redone : undone);
      }
    };
    if (active) {
      document.addEventListener("keydown", press);
    }
    return () => {
      document.removeEventListener("keydown", press);
    };
  }, [active, setMarking]);
  return {
    color,
    mark: (mark: Mark) => {
      setMarking((before) => marked(before, mark));
    },
    marking: markings.get(picture) ?? NO_MARKS,
    redo: () => {
      setMarking(redone);
    },
    setColor,
    setTool,
    tool,
    undo: () => {
      setMarking(undone);
    },
  };
};
