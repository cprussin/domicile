import { css } from "../../styled-system/css";

/**
 * What a big screen shows from the first paint while the desk boots, so the
 * plain page never flashes and the windows open out of sight. `DeskBoot` sets
 * `data-desk` on `<html>`: `plain` takes it away at once, `ready` fades it out.
 * Mounted by `DeskBoot`.
 */
export const BootSplash = () => (
  <div aria-hidden="true" className={splashStyles}>
    <div className={contentStyles}>
      <svg className={markStyles} fill="none" viewBox="0 0 28 28">
        <path
          d="M4 13 14 4l10 9v11H4V13Z"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          className={chevronStyles}
          d="m11 15-3 3 3 3M17 15l3 3-3 3"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
      <p className={titleStyles}>Booting Domicile</p>
      <p className={lineStyles}>
        A whole desktop, in a tab. Lighter than it sounds.
      </p>
      <span className={barStyles} />
    </div>
  </div>
);

const splashStyles = css({
  "@media (min-width: 1024px) and (pointer: fine) and (scripting: enabled)": {
    display: "flex",
  },
  alignItems: "center",
  // If the scripts never run, nothing says the desk won't come: the plain
  // page shows anyway.
  animation: "splashGiveUp 0.35s ease-out 15s forwards",
  backgroundColor: "background",
  display: "none",
  "html[data-desk=plain] &": { display: "none" },
  "html[data-desk=ready] &": {
    opacity: 0,
    pointerEvents: "none",
    transition: "opacity 0.35s ease-out",
  },
  inset: 0,
  justifyContent: "center",
  position: "fixed",
  zIndex: 60,
});

// A desk that boots fast shows a plain backdrop, not a splash that blinks.
const contentStyles = css({
  _motionSafe: { animation: "splashIn 0.3s ease-out 0.6s backwards" },
  alignItems: "center",
  display: "flex",
  flexDirection: "column",
  gap: 3,
});

const markStyles = css({
  blockSize: 16,
  color: "foreground",
  inlineSize: 16,
  marginBlockEnd: 3,
});

const chevronStyles = css({ color: "accent" });

const titleStyles = css({
  fontFamily: "display",
  fontSize: "2xl",
  fontWeight: "bold",
});

const lineStyles = css({ color: "muted" });

const barStyles = css({
  _before: {
    _motionSafe: { animation: "splashSweep 1.1s ease-in-out infinite" },
    backgroundImage:
      "linear-gradient(90deg, transparent, var(--colors-accent), transparent)",
    content: '""',
    inlineSize: "40%",
    inset: 0,
    position: "absolute",
  },
  blockSize: "2px",
  borderRadius: "full",
  inlineSize: 48,
  marginBlockStart: 4,
  overflow: "hidden",
  position: "relative",
});
