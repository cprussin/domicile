"use client";

import { useState } from "react";

import { css } from "../../styled-system/css";
import type { Shell } from "./shells";

/** One desktop at a time, from the ones made on Domicile, picked by name. */
export const ShellPicker = ({ shells }: { shells: readonly Shell[] }) => {
  const [picked, setPicked] = useState(0);
  const [trying, setTrying] = useState(false);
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
              setTrying(false);
            }}
            type="button"
          >
            {name}
          </button>
        ))}
      </div>
      {shown === undefined ? undefined : (
        <>
          {trying && shown.tryAt !== undefined ? (
            <iframe
              allow="fullscreen"
              className={pictureStyles}
              src={shown.tryAt}
              title={`${shown.name}, running`}
            />
          ) : (
            <img
              alt={`${shown.name}, a desktop made on Domicile`}
              className={pictureStyles}
              height={1000}
              src={shown.picture}
              width={1600}
            />
          )}
          <figcaption className={captionStyles}>
            <span>
              <strong>{shown.name}.</strong> {shown.pitch}
            </span>
            {shown.tryAt === undefined ? undefined : (
              <TryControl
                name={shown.name}
                onTry={() => {
                  setTrying(true);
                }}
                tryAt={shown.tryAt}
                trying={trying}
              />
            )}
          </figcaption>
        </>
      )}
    </figure>
  );
};

/** Try a desktop, or once it's running, open it on a page of its own. */
const TryControl = ({
  name,
  onTry,
  trying,
  tryAt,
}: {
  name: string;
  onTry: () => void;
  trying: boolean;
  tryAt: string;
}) =>
  trying ? (
    <a
      className={tryStyles}
      href={tryAt}
      // Takes the focus from the button it replaces: the visitor's place
      // stays put.
      ref={(link) => {
        link?.focus();
      }}
      rel="noopener"
      target="_blank"
    >
      Open {name} in a new tab <span aria-hidden="true">↗</span>
    </a>
  ) : (
    <button className={tryStyles} onClick={onTry} type="button">
      Try {name}
    </button>
  );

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
const captionStyles = css({
  alignItems: "baseline",
  color: "muted",
  display: "flex",
  flexWrap: "wrap",
  gap: 3,
  justifyContent: "space-between",
});
const tryStyles = css({
  _hover: { textDecoration: "underline" },
  color: "accent",
  cursor: "pointer",
  fontWeight: "semibold",
  whiteSpace: "nowrap",
});
