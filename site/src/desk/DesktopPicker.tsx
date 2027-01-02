"use client";

import { useEffect, useRef } from "react";

import { css, cx } from "../../styled-system/css";
import { Accent } from "../page/Accent";
import type { Desktop } from "./desktops";
import { DESKTOPS, desktopAt, NAMES } from "./desktops";

/** The tour's last stop, by name. */
export const PICKER = "Switch desktop";

/** What each desktop is like, in a few words. */
const LIKE: Record<Desktop, string> = {
  atlas: "Windows on a map",
  manganese: "Tiles and tabs",
  nightjar: "All keyboard, all amber",
  stipple: "1984, in one bit",
};

/**
 * The tour's last stop: every desktop the homepage can run, over a dimmed
 * desk. The one running only goes back to it.
 */
export const DesktopPicker = ({
  current,
  onClose,
}: {
  current: Desktop;
  onClose: () => void;
}) => {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = panel.current;
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") {
        onClose();
      }
    };
    element?.addEventListener("keydown", onKey);
    element?.focus();
    return () => {
      element?.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <Accent product="domicile">
      <button
        aria-label="Back to the desktop"
        className={behindStyles}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="desktop-picker-title"
        className={panelStyles}
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <h2 className={titleStyles} id="desktop-picker-title">
          Now swap the whole desktop.
        </h2>
        <p className={ledeStyles}>
          Each one is a web app on the same Domicile. On the real thing, your
          windows stay open.
        </p>
        <ul className={listStyles}>
          {DESKTOPS.map((desktop) => (
            <li key={desktop}>
              {desktop === current ? (
                <button
                  aria-current="true"
                  className={choiceStyles}
                  onClick={onClose}
                  type="button"
                >
                  <Choice desktop={desktop} like="You're here" />
                </button>
              ) : (
                <a className={choiceStyles} href={desktopAt(desktop)}>
                  <Choice desktop={desktop} like={LIKE[desktop]} />
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Accent>
  );
};

const Choice = ({ desktop, like }: { desktop: Desktop; like: string }) => (
  <>
    <span aria-hidden className={cx(miniStyles, MINI[desktop])}>
      <i />
      <i />
      <i />
      <i />
    </span>
    <strong>{NAMES[desktop]}</strong>
    <small>{like}</small>
  </>
);

const behindStyles = css({
  _motionSafe: { animation: "splashIn 180ms {easings.out}" },
  backgroundColor: "rgb(0 0 0 / 0.6)",
  cursor: "default",
  inset: 0,
  position: "fixed",
  zIndex: 53,
});
const panelStyles = css({
  _focusVisible: { outline: "none" },
  _motionSafe: { animation: "panelIn 180ms {easings.out}" },
  backgroundColor: "card",
  blockSize: "fit-content",
  borderRadius: "2xl",
  borderWidth: "1px",
  boxShadow: "2xl",
  color: "foreground",
  display: "grid",
  gap: 4,
  // Centered, clear of the tour under it.
  inlineSize: "fit-content",
  inset: 0,
  insetBlockEnd: 14,
  margin: "auto",
  maxInlineSize: "calc(100vw - 4rem)",
  padding: 7,
  position: "fixed",
  zIndex: 54,
});
const titleStyles = css({
  fontFamily: "display",
  fontSize: "4xl",
  fontWeight: "bold",
  letterSpacing: "tight",
  lineHeight: "none",
});
const ledeStyles = css({ color: "muted" });
const listStyles = css({
  display: "grid",
  gap: 4,
  gridTemplateColumns: "repeat(4, 12.5rem)",
  listStyle: "none",
  padding: 0,
});
const choiceStyles = css({
  _hover: { borderColor: "accent" },
  "& small": { color: "muted", fontSize: "sm" },
  "&[aria-current=true]": { borderColor: "accent" },
  borderRadius: "xl",
  borderWidth: "1px",
  cursor: "pointer",
  display: "grid",
  inlineSize: "full",
  padding: 2.5,
  textAlign: "start",
});

// Each desktop in miniature, from a bar and three windows.
const miniStyles = css({
  "& i": { position: "absolute" },
  aspectRatio: "16 / 10",
  borderRadius: "md",
  display: "block",
  marginBlockEnd: 2,
  overflow: "hidden",
  position: "relative",
});
const MINI: Record<Desktop, string> = {
  atlas: css({
    "& i": {
      backgroundColor: "neutral.900",
      borderColor: "orange.800",
      borderRadius: "xs",
      borderWidth: "1.5px",
    },
    "& i:nth-child(1)": {
      backgroundColor: "stone.950",
      borderRadius: "none",
      borderWidth: 0,
      inset: "0 0 86%",
    },
    "& i:nth-child(2)": { inset: "26% 52% 38% 8%" },
    "& i:nth-child(3)": { inset: "36% 14% 36% 58%" },
    "& i:nth-child(4)": { inset: "72% 30% 6% 34%" },
    backgroundColor: "teal.950",
    backgroundImage:
      "repeating-radial-gradient(ellipse at 70% 80%, transparent 0 9px, {colors.teal.800} 9px 10px)",
  }),
  manganese: css({
    "& i": {
      backgroundColor: "neutral.900",
      borderColor: "neutral.700",
      borderRadius: "sm",
      borderWidth: "1px",
    },
    "& i:nth-child(1)": {
      backgroundColor: "white",
      borderWidth: 0,
      inset: "4% 88% 89% 5%",
    },
    "& i:nth-child(2)": {
      borderColor: "cyan.500",
      boxShadow: "0 0 10px {colors.cyan.500}",
      inset: "16% 4% 48%",
    },
    "& i:nth-child(3)": { inset: "56% 52% 6% 4%" },
    "& i:nth-child(4)": { inset: "56% 4% 6% 52%" },
    backgroundImage:
      "linear-gradient(140deg, {colors.neutral.950}, {colors.indigo.950} 60%, {colors.cyan.950})",
  }),
  nightjar: css({
    "& i": { borderColor: "amber.400", borderWidth: "1px" },
    "& i:nth-child(1)": {
      backgroundColor: "amber.400",
      inset: "90% 30% 4% 4%",
    },
    "& i:nth-child(2)": { borderWidth: "2px", inset: "5% 52% 16% 4%" },
    "& i:nth-child(3)": { inset: "5% 4% 54% 52%", opacity: 0.6 },
    "& i:nth-child(4)": { inset: "52% 4% 16% 52%", opacity: 0.6 },
    backgroundColor: "neutral.950",
  }),
  stipple: css({
    "& i": {
      backgroundColor: "white",
      borderColor: "black",
      borderWidth: "1.5px",
    },
    "& i:nth-child(1)": { borderWidth: 0, inset: "0 0 88%" },
    "& i:nth-child(2)": {
      backgroundImage:
        "repeating-linear-gradient(black 0 1px, transparent 1px 3px)",
      backgroundRepeat: "no-repeat",
      backgroundSize: "100% 9px",
      inset: "20% 34% 20% 8%",
    },
    "& i:nth-child(3)": { inset: "52% 10% 30% 78%" },
    "& i:nth-child(4)": { inset: "76% 10% 6% 78%" },
    backgroundColor: "white",
    backgroundImage: "radial-gradient(black 32%, transparent 36%)",
    backgroundSize: "3px 3px",
  }),
};
