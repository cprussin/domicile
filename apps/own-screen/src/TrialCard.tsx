import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { css, cva } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { ChangeForm } from "./ChangeForm";
import type { Trial } from "./trial-schema";

/** What the user does with the shell they are trying. */
export type Pick = ["keep" | "back" | "undo" | "stop"] | ["change", string];

type Props = {
  /** Called with the card's size once it is drawn, and when that changes. */
  onDrawn: (width: number, height: number) => void;
  onPick: (...pick: Pick) => void;
  /** Called when the keyboard should go back to the desk. */
  onTyped: () => void;
  trial: Trial;
};

/** What the card says under its heading. */
const noteOn = (changes: Trial["changes"]): string => {
  if (changes === null) {
    return "Logging out also takes you back";
  } else if (changes.changing) {
    return "Making your change…";
  } else if (changes.note !== null) {
    return changes.note;
  } else if (changes.made === 0) {
    return "Your windows stayed open";
  } else {
    return changes.made === 1
      ? "1 change so far"
      : `${changes.made} changes so far`;
  }
};

/**
 * Says which shell the user is trying, and keeps it, goes back or asks for a
 * change to it. The window it is in takes the card's size.
 */
export const TrialCard = ({ onDrawn, onPick, onTyped, trial }: Props) => {
  const { backTo, changes, trying } = trial;
  const card = useRef<HTMLDivElement>(null);
  // Each trial asked about takes one pick.
  const [pickedOn, setPickedOn] = useState<Trial>();
  const picked = pickedOn === trial;
  const pick = (...what: Pick) => {
    setPickedOn(trial);
    onPick(...what);
  };
  // The window hides until it hears a size, and a hidden page gets no frame, so
  // this waits for none.
  useLayoutEffect(() => {
    if (card.current !== null) {
      const { height, width } = card.current.getBoundingClientRect();
      onDrawn(Math.ceil(width), Math.ceil(height));
    }
  });
  // A press anywhere but in the field took the desk's keyboard for nothing.
  useEffect(() => {
    const pressed = () => {
      if (!(document.activeElement instanceof HTMLInputElement)) {
        onTyped();
      }
    };
    addEventListener("pointerup", pressed);
    return () => {
      removeEventListener("pointerup", pressed);
    };
  }, [onTyped]);
  return (
    <div className={cardStyles({ changes: changes !== null })} ref={card}>
      <div className={wordsStyles}>
        <h1 className={headingStyles}>You're trying {trying}</h1>
        <p aria-live="polite" className={noteStyles}>
          {noteOn(changes)}
        </p>
      </div>
      <div className={buttonsStyles}>
        <Button
          disabled={picked}
          onClick={() => {
            pick("back");
          }}
        >
          {`Back to ${backTo}`}
        </Button>
        <Button
          disabled={picked}
          onClick={() => {
            pick("keep");
          }}
          variant="accent"
        >
          {changes === null ? `Keep ${trying}` : "Keep"}
        </Button>
      </div>
      {changes !== null && (
        <ChangeForm
          canUndo={changes.made > 0}
          changing={changes.changing}
          disabled={picked}
          onChange={(text) => {
            pick("change", text);
          }}
          onStop={() => {
            pick("stop");
          }}
          onTyped={onTyped}
          onUndo={() => {
            pick("undo");
          }}
        />
      )}
    </div>
  );
};

const cardStyles = cva({
  base: {
    alignItems: "center",
    backgroundColor: "card",
    border: "1px solid {colors.borderStrong}",
    borderRadius: "2xl",
    columnGap: 6,
    display: "flex",
    flexWrap: "wrap",
    maxInlineSize: 160,
    paddingBlock: 3.5,
    paddingInline: 4,
    // Long names put the buttons on a line of their own.
    rowGap: 3,
  },
  variants: {
    changes: {
      false: { inlineSize: "max-content" },
      true: { inlineSize: 160 },
    },
  },
});

const wordsStyles = css({ flexGrow: 1, minInlineSize: 0 });

const buttonsStyles = flex({
  flexShrink: 0,
  gap: 2.5,
  marginInlineStart: "auto",
  whiteSpace: "nowrap",
});

const headingStyles = css({
  fontWeight: "semibold",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

const noteStyles = css({ color: "muted", fontSize: "sm" });
