import type { ReactNode } from "react";

import { css, cva } from "../styled-system/css";
import { stack } from "../styled-system/patterns";

type Props = {
  /** The answers, under what is asked. */
  actions: ReactNode;
  children: ReactNode;
  /** A line under the answers. */
  note?: ReactNode;
  width: "narrow" | "wide";
};

/**
 * The card a question is on. What is asked scrolls when it is long; the answers
 * stay in sight.
 */
export const Sheet = ({ actions, children, note, width }: Props) => (
  <div className={sheetStyles({ width })}>
    <div className={askedStyles}>{children}</div>
    <div className={actionsStyles}>{actions}</div>
    {note !== undefined && <p className={noteStyles}>{note}</p>}
  </div>
);

const sheetStyles = cva({
  base: stack.raw({
    backgroundColor: "card",
    border: "1px solid {colors.borderStrong}",
    borderRadius: "2xl",
    boxShadow: "2xl",
    gap: 0,
    inlineSize: "full",
    maxBlockSize: "full",
    paddingBlock: 6.5,
  }),
  variants: {
    width: {
      narrow: { maxInlineSize: 120 },
      wide: { maxInlineSize: 160 },
    },
  },
});

const askedStyles = css({
  // A glow at the foot says there is more below. The end of what is asked
  // covers it, once it is in sight.
  background:
    "linear-gradient({colors.card}, {colors.card}) bottom / 100% {spacing.8} no-repeat local, linear-gradient(transparent, {colors.borderStrong}) bottom / 100% {spacing.8} no-repeat scroll",
  flexShrink: 1,
  minBlockSize: 0,
  overflowY: "auto",
  paddingInline: 8,
});

const actionsStyles = css({
  display: "flex",
  flexShrink: 0,
  gap: 3,
  paddingBlockStart: 5,
  paddingInline: 8,
});

const noteStyles = css({
  color: "muted",
  flexShrink: 0,
  fontSize: "sm",
  marginBlockStart: 3.5,
  paddingInline: 8,
});
