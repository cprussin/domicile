import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import type { ReactNode } from "react";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";

type Props = { title: string; children: ReactNode };

/** Rows used now and then, under a heading that shows and hides them. */
export const Fold = ({ children, title }: Props) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={foldStyles} data-row="">
      <button
        aria-controls={id}
        aria-expanded={open}
        className={buttonStyles}
        onClick={() => {
          setOpen(!open);
        }}
        type="button"
      >
        {title}
        <CaretDownIcon className={caretStyles} size={14} />
      </button>
      <div
        className={bodyStyles}
        data-open={open ? "" : undefined}
        id={id}
        inert={!open}
      >
        <div className={rowsStyles}>{children}</div>
      </div>
    </div>
  );
};

const foldStyles = css({
  "&:first-child": { borderBlockStart: "none", paddingBlockStart: 0 },
  "&:last-child": { paddingBlockEnd: 0 },
  borderBlockStart: "1px solid {colors.divider}",
  paddingBlock: 1.5,
});

const buttonStyles = flex({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  align: "center",
  background: "none",
  blockSize: 8,
  borderRadius: "md",
  borderStyle: "none",
  color: { _hover: "foreground", base: "muted" },
  cursor: "pointer",
  font: "inherit",
  fontSize: "ui",
  inlineSize: "100%",
  justify: "space-between",
  padding: 0,
});

const caretStyles = css({
  "[aria-expanded=true] > &": { transform: "rotate(180deg)" },
  transition: "transform {durations.normal} {easings.out}",
});

const bodyStyles = css({
  "&[data-open]": { gridTemplateRows: "1fr" },
  display: "grid",
  gridTemplateRows: "0fr",
  // main-thread animation: a fold opens once, on a press.
  transition: "grid-template-rows {durations.normal} {easings.out}",
});

const rowsStyles = css({
  minBlockSize: 0,
  overflow: "hidden",
});
