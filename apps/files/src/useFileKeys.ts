import { useEffect, useRef } from "react";

import { columnsOf, stepIn } from "./grid-step";

/** What the keys do to the files shown. */
export type FileKeys = {
  onAll: () => void;
  /** Moves the picks to the trash, or deletes them `forever`. */
  onDelete: (forever: boolean) => void;
  onHidden: () => void;
  onNewFolder: () => void;
  onNone: () => void;
  onOpen: () => void;
  onPreview: () => void;
  onRename: () => void;
  /** Moves the pick by `by` entries, taking those between with `extend`. */
  onStep: (by: number, extend: boolean) => void;
  onTrail: (by: -1 | 1) => void;
  onUndo: () => void;
  onUp: () => void;
};

/**
 * The keys of a file manager, wherever the focus is but in a text field, a
 * menu or a dialog: arrows (with Shift for a range), Home, End, Enter, Space,
 * Escape, Backspace or Alt+Up, Alt+Left and Alt+Right, F2, Delete (with
 * Shift for good), Ctrl+A, Ctrl+H, Ctrl+Z and Ctrl+Shift+N.
 */
export const useFileKeys = (keys: FileKeys) => {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  }, [keys]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !isTakenBy(event)) {
        const done = actOf(event, latest.current);
        if (done !== undefined) {
          event.preventDefault();
          done();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);
};

/** Whether what has the focus takes `event`'s key itself. */
const isTakenBy = ({ key, target }: KeyboardEvent): boolean =>
  target instanceof Element &&
  (target.closest(
    "input, textarea, [role=menu], [role=dialog]:not([data-toast])",
  ) !== null ||
    ((key === "Enter" || key === " ") && target.closest("button") !== null));

/** What `event`'s keys do, if anything. */
const actOf = (
  event: KeyboardEvent,
  keys: FileKeys,
): (() => void) | undefined => {
  if (event.altKey) {
    switch (event.key) {
      case "ArrowLeft": {
        return () => {
          keys.onTrail(-1);
        };
      }
      case "ArrowRight": {
        return () => {
          keys.onTrail(1);
        };
      }
      case "ArrowUp": {
        return keys.onUp;
      }
      default: {
        return undefined;
      }
    }
  } else if (event.ctrlKey) {
    switch (event.key) {
      case "a": {
        return keys.onAll;
      }
      case "h": {
        return keys.onHidden;
      }
      case "N": {
        return keys.onNewFolder;
      }
      case "z": {
        return keys.onUndo;
      }
      default: {
        return undefined;
      }
    }
  } else {
    return plainActOf(event, keys);
  }
};

const plainActOf = (
  { key, shiftKey }: KeyboardEvent,
  keys: FileKeys,
): (() => void) | undefined => {
  switch (key) {
    case "Enter": {
      return keys.onOpen;
    }
    case " ": {
      return keys.onPreview;
    }
    case "Delete": {
      return () => {
        keys.onDelete(shiftKey);
      };
    }
    case "F2": {
      return keys.onRename;
    }
    case "Escape": {
      return keys.onNone;
    }
    case "Backspace": {
      return keys.onUp;
    }
    case "Home": {
      return () => {
        keys.onStep(Number.NEGATIVE_INFINITY, shiftKey);
      };
    }
    case "End": {
      return () => {
        keys.onStep(Number.POSITIVE_INFINITY, shiftKey);
      };
    }
    default: {
      const by = stepIn(key, columnsShown());
      return by === undefined
        ? undefined
        : () => {
            keys.onStep(by, shiftKey);
          };
    }
  }
};

/** How many files are beside each other now. */
const columnsShown = (): number =>
  columnsOf(
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
      (option) => option.offsetTop,
    ),
  );
