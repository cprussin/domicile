import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useLayoutEffect, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Trial } from "./trial-schema";

/** What the user does with the shell they are trying. */
export type Pick = "keep" | "back";

type Props = {
  /** Called with the card's size once it is drawn, and when that changes. */
  onDrawn: (width: number, height: number) => void;
  onPick: (pick: Pick) => void;
  trial: Trial;
};

/**
 * Says which shell the user is trying, and keeps it or goes back. The window it
 * is in takes the card's size.
 */
export const TrialCard = ({
  onDrawn,
  onPick,
  trial: { backTo, trying },
}: Props) => {
  const card = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(false);
  const pick = (what: Pick) => () => {
    setPicked(true);
    onPick(what);
  };
  // The window hides until it hears a size, and a hidden page gets no frame, so
  // this waits for none.
  useLayoutEffect(() => {
    if (card.current !== null) {
      const { height, width } = card.current.getBoundingClientRect();
      onDrawn(Math.ceil(width), Math.ceil(height));
    }
  });
  return (
    <div className={cardStyles} ref={card}>
      <div className={wordsStyles}>
        <h1 className={headingStyles}>You're trying {trying}</h1>
        <p className={noteStyles}>Logging out also takes you back</p>
      </div>
      <div className={buttonsStyles}>
        <Button disabled={picked} onClick={pick("back")} variant="primary">
          {`Back to ${backTo}`}
        </Button>
        <Button disabled={picked} onClick={pick("keep")} variant="accent">
          {`Keep ${trying}`}
        </Button>
      </div>
    </div>
  );
};

const cardStyles = flex({
  align: "center",
  backgroundColor: "card",
  border: "1px solid {colors.borderStrong}",
  borderRadius: "2xl",
  columnGap: 6,
  inlineSize: "max-content",
  maxInlineSize: 160,
  paddingBlock: 3.5,
  paddingInline: 4,
  // Long names put the buttons on a line of their own.
  rowGap: 3,
  wrap: "wrap",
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
