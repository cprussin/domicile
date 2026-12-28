import { css } from "../styled-system/css";

/** Domicile's mark. */
export const DomicileMark = () => (
  <svg
    aria-hidden="true"
    className={markStyles}
    fill="none"
    viewBox="0 0 28 28"
  >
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
);

const markStyles = css({
  blockSize: 8,
  color: "accent",
  flexShrink: 0,
  inlineSize: 8,
});

const chevronStyles = css({ color: "foreground" });
