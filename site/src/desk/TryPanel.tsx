"use client";

import type { BarMenu } from "@domicile-desktop/showcase-kit/bar-menus";
import { CopyButton } from "@domicile-desktop/site-kit/CopyButton";
import { useEffect, useRef } from "react";

import { css } from "../../styled-system/css";
import { TRY } from "../home/try-command";
import { Accent } from "../page/Accent";

/** The button in Manganese's bar that opens the panel, from itself. */
export const TryButton = ({
  onPress,
}: {
  onPress: (button: HTMLElement) => void;
}) => (
  <button
    aria-haspopup="dialog"
    className={buttonStyles}
    onClick={(event) => {
      onPress(event.currentTarget);
    }}
    // Keeps the keyboard in an open panel, so a press here closes it rather
    // than its losing the keyboard closing it first.
    onMouseDown={(event) => {
      event.preventDefault();
    }}
    type="button"
  >
    Try it
  </button>
);

/** The same, as a showcase desktop shows it in its bar. */
export const tryMenu = (
  tryIt: () => void,
  open: (url: string) => void,
): BarMenu => ({
  groups: [
    [
      { label: "In a window, tonight", run: () => tryIt() },
      { label: "Every way to install", run: () => open("/docs/install") },
    ],
  ],
  name: "Try it",
});

/**
 * The one command that runs the desktop for real, in a panel under `from`, or
 * in the middle of the desk with no button to come from.
 */
export const TryPanel = ({
  from,
  onClose,
}: {
  from: HTMLElement | undefined;
  onClose: () => void;
}) => {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = panel.current;
    const listening = new AbortController();
    const { signal } = listening;
    element?.addEventListener(
      "focusout",
      ({ relatedTarget }) => {
        // Another window taking the keyboard, such as the terminal the
        // command goes in, leaves it open.
        if (
          document.hasFocus() &&
          !(relatedTarget instanceof Node && element.contains(relatedTarget))
        ) {
          onClose();
        }
      },
      { signal },
    );
    element?.addEventListener(
      "keydown",
      ({ key }) => {
        if (key === "Escape") {
          onClose();
          from?.focus();
        }
      },
      { signal },
    );
    // The keyboard goes to the panel as it opens.
    element?.focus();
    return () => {
      listening.abort();
    };
  }, [from, onClose]);
  const under = from?.getBoundingClientRect();
  return (
    <Accent product="domicile">
      <div
        aria-labelledby="try-panel-title"
        className={panelStyles}
        data-from={under === undefined ? "nowhere" : "bar"}
        ref={panel}
        role="dialog"
        style={
          under === undefined
            ? undefined
            : {
                insetBlockStart: under.bottom + 12,
                insetInlineStart: under.left,
              }
        }
        tabIndex={-1}
      >
        <h2 className={titleStyles} id="try-panel-title">
          Try it tonight.
        </h2>
        <p className={ledeStyles}>
          The real thing, in a window on the desktop you have now. Nothing to
          install but{" "}
          <a href="https://nixos.org/download" rel="noopener" target="_blank">
            Nix
          </a>
          .
        </p>
        <div className={commandStyles}>
          <code>{TRY}</code>
          <CopyButton text={TRY} />
        </div>
        <p className={moreStyles}>
          No Nix?{" "}
          <a href="/docs/install" rel="noopener" target="_blank">
            Every way to install
          </a>
        </p>
      </div>
    </Accent>
  );
};

/** Domicile's color into Manganese's. */
const BLEND = "linear-gradient(100deg, {colors.domicile}, {colors.manganese})";

const buttonStyles = css({
  _hover: {
    boxShadow:
      "0 0 18px color-mix(in oklab, {colors.domicile} 75%, transparent)",
    filter: "brightness(1.1)",
  },
  backgroundImage: BLEND,
  borderRadius: "full",
  boxShadow: "0 0 12px color-mix(in oklab, {colors.domicile} 45%, transparent)",
  color: "background",
  cursor: "pointer",
  fontSize: "sm",
  fontWeight: "semibold",
  marginInlineStart: 2,
  paddingBlock: 0.5,
  paddingInline: 3.5,
  transition:
    "box-shadow {durations.fast} {easings.out}, filter {durations.fast} {easings.out}",
  whiteSpace: "nowrap",
});

const panelStyles = css({
  _focusVisible: { outline: "none" },
  _motionSafe: { animation: "panelIn 180ms {easings.out}" },
  "& a": { color: "accent", textDecoration: "underline" },
  "&[data-from=nowhere]": {
    insetBlockStart: "20%",
    insetInline: 0,
    marginInline: "auto",
  },
  // A glow in the corner it opens from, and an edge in the button's colors.
  background: `radial-gradient(120% 90% at 0% 0%, color-mix(in oklab, {colors.domicile} 28%, transparent), transparent 60%) padding-box, linear-gradient({colors.card}, {colors.card}) padding-box, ${BLEND} border-box`,
  border: "1px solid transparent",
  borderRadius: "2xl",
  boxShadow:
    "0 24px 64px rgb(0 0 0 / 0.55), 0 0 48px color-mix(in oklab, {colors.domicile} 25%, transparent)",
  color: "foreground",
  display: "grid",
  gap: 4,
  inlineSize: "39rem",
  maxInlineSize: "calc(100vw - 2rem)",
  padding: 7,
  position: "fixed",
  transformOrigin: "top left",
  zIndex: 60,
});
const titleStyles = css({
  fontFamily: "display",
  fontSize: "4xl",
  fontWeight: "bold",
  letterSpacing: "tight",
  lineHeight: "none",
});
const ledeStyles = css({ color: "muted", textWrap: "pretty" });
// Dark in both themes, as code blocks are.
const commandStyles = css({
  "& button": { color: "syntax.plain" },
  "& code": {
    _before: { color: "syntax.function", content: '"$ "' },
    fontFamily: "code",
    fontSize: "sm",
    minInlineSize: 0,
    overflowX: "auto",
    whiteSpace: "nowrap",
  },
  alignItems: "center",
  backgroundColor: "syntax.ground",
  border: "1px solid {colors.border}",
  borderRadius: "lg",
  color: "syntax.plain",
  display: "grid",
  gap: 3,
  gridTemplateColumns: "minmax(0, 1fr) auto",
  paddingBlock: 2.5,
  paddingInlineEnd: 2.5,
  paddingInlineStart: 4,
});
const moreStyles = css({ color: "muted", fontSize: "sm" });
