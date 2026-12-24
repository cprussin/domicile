"use client";

import { useState } from "react";

import { css } from "../../styled-system/css";
import type { Shell } from "./shells";

/** One desktop at a time, from the ones made on Domicile, picked by name. */
export const ShellPicker = ({ shells }: { shells: readonly Shell[] }) => {
  const [picked, setPicked] = useState(0);
  const shown = shells[picked];
  return (
    <figure className={figureStyles}>
      <div aria-label="Desktops" className={tabsStyles} role="group">
        {shells.map(({ name }, index) => (
          <button
            aria-pressed={index === picked}
            className={tabStyles}
            key={name}
            onClick={() => {
              setPicked(index);
            }}
            type="button"
          >
            {name}
          </button>
        ))}
      </div>
      {shown === undefined ? undefined : (
        <>
          <img
            alt={`${shown.name}, a desktop made on Domicile`}
            className={pictureStyles}
            height={1000}
            src={shown.picture}
            width={1600}
          />
          <figcaption className={captionStyles}>
            <strong>{shown.name}.</strong> {shown.pitch}
          </figcaption>
        </>
      )}
    </figure>
  );
};

const figureStyles = css({ display: "grid", gap: 3, margin: 0 });
const tabsStyles = css({ display: "flex", flexWrap: "wrap", gap: 2 });
const tabStyles = css({
  "&[aria-pressed=true]": { backgroundColor: "accent", color: "background" },
  backgroundColor: "card",
  borderRadius: "full",
  borderWidth: "1px",
  cursor: "pointer",
  fontWeight: "semibold",
  minBlockSize: 9,
  paddingInline: 4,
});
const pictureStyles = css({
  aspectRatio: "16 / 10",
  blockSize: "auto",
  borderRadius: "lg",
  borderWidth: "1px",
  inlineSize: "100%",
  objectFit: "cover",
});
const captionStyles = css({ color: "muted" });
