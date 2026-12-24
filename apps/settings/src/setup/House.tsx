import { css } from "../../styled-system/css";

/** Domicile's mark: a house with a light in its window. */
export const House = () => (
  <svg
    aria-hidden
    className={houseStyles}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2.5}
    viewBox="0 0 64 64"
  >
    <path d="M10 30 L32 11 L54 30 V53 Q54 55 52 55 H12 Q10 55 10 53 Z" />
    <path d="M27 55 V42 Q27 40 29 40 H35 Q37 40 37 42 V55" />
    <rect
      fill="currentColor"
      height="7"
      rx="1.5"
      stroke="none"
      width="7"
      x="28.5"
      y="25"
    />
  </svg>
);

const houseStyles = css({ blockSize: 28, color: "accent", inlineSize: 28 });
