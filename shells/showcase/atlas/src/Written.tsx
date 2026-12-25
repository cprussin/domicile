// What the user writes on the map: sticky notes and the names of places.

import { useDesk } from "@domicile-desktop/showcase-kit/desk";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { pressOf } from "@domicile-desktop/showcase-kit/drag";
import type { KeyboardEvent, PointerEvent } from "react";
import { useCallback, useEffect, useRef } from "react";

import type { Note, Place } from "./kept-sheet";

type Props = {
  /** Just put there, so the user is about to write it. */
  fresh: boolean;
  onMove: (press: Press) => void;
  /** An empty text is taken off the map once the user leaves it. */
  onWrite: (text: string) => void;
  onEmpty: () => void;
};

export const StickyNote = ({ note, ...props }: Props & { note: Note }) => {
  const field = useWritten<HTMLTextAreaElement>(props);
  return (
    <textarea
      {...field}
      aria-label="Note"
      className="note"
      placeholder="Write here"
      style={{ left: note.x, top: note.y }}
      value={note.text}
    />
  );
};

export const PlaceName = ({ place, ...props }: Props & { place: Place }) => {
  const field = useWritten<HTMLInputElement>(props);
  return (
    <input
      {...field}
      aria-label="Place"
      autoComplete="off"
      className="place"
      placeholder="Name this place"
      spellCheck={false}
      style={{ left: place.x, top: place.y }}
      value={place.name}
    />
  );
};

/** The props of a field that is dragged until the user is writing in it. */
const useWritten = <T extends HTMLInputElement | HTMLTextAreaElement>({
  fresh,
  onEmpty,
  onMove,
  onWrite,
}: Props) => {
  const { borrowKeyboard } = useDesk();
  const element = useRef<T>(null);
  const giveBack = useRef<(() => void) | undefined>(undefined);
  const write = useCallback(() => {
    giveBack.current = borrowKeyboard();
    element.current?.focus();
  }, [borrowKeyboard]);
  useEffect(() => {
    if (fresh) {
      write();
    }
  }, [fresh, write]);
  return {
    onBlur: () => {
      if (element.current?.value.trim() === "") {
        onEmpty();
      }
    },
    onChange: () => {
      onWrite(element.current?.value ?? "");
    },
    onClick: write,
    onKeyDown: (event: KeyboardEvent<T>) => {
      if (
        event.key === "Escape" ||
        (event.key === "Enter" && event.currentTarget.tagName === "INPUT")
      ) {
        event.currentTarget.blur();
        giveBack.current?.();
      }
    },
    onPointerDown: (event: PointerEvent<T>) => {
      if (event.button === 0 && document.activeElement !== element.current) {
        // A press drags it; the click that ends one in place writes.
        event.preventDefault();
        onMove(pressOf(event));
      }
    },
    ref: element,
  };
};
