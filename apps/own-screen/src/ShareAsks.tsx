import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { GlobeIcon } from "@phosphor-icons/react/dist/ssr/Globe";
import { MonitorIcon } from "@phosphor-icons/react/dist/ssr/Monitor";
import { useState } from "react";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { AppAnswer, Offer } from "./app-request";
import { Sheet } from "./Sheet";

type Props = {
  answered: boolean;
  asker: string;
  /** Whether the user may pick more than one. */
  multiple: boolean;
  offers: readonly Offer[];
  onAnswer: (answer: AppAnswer) => void;
  /** Whether the shell asks, for a recording of its own. */
  records: boolean;
};

/** Asks which screen or window an application may record. None is picked. */
export const ShareAsks = ({
  answered,
  asker,
  multiple,
  offers,
  onAnswer,
  records,
}: Props) => {
  const [picked, setPicked] = useState<readonly Offer[]>([]);
  const screens = offers.filter(({ pick }) => pick.type === "monitor").length;
  const nameOf = (offer: Offer) => nameFor(offer, screens);
  const verb = records ? "Record" : "Share";
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no={records ? "Don't record" : "Don't share"}
          onNo={() => {
            onAnswer({ kind: "canceled" });
          }}
          onYes={
            picked.length === 0
              ? undefined
              : () => {
                  onAnswer({
                    kind: "screen_cast",
                    sources: picked.map(({ pick }) => pick),
                  });
                }
          }
          yes={yesTo(verb, picked, nameOf)}
        />
      }
      width="wide"
    >
      <h1 className={headingStyles}>
        {records
          ? "What should the recording show?"
          : `What should ${asker} see?`}
      </h1>
      <p className={meansStyles}>
        {records
          ? "It keeps a video of what you pick."
          : "It may show other people what you pick."}
      </p>
      <div
        {...(multiple
          ? { "aria-label": "What to share", role: "group" }
          : { "aria-label": "What to share", role: "radiogroup" })}
        className={offersStyles}
      >
        {offers.map((offer) => {
          const isPicked = picked.includes(offer);
          return (
            <button
              {...(multiple
                ? { "aria-checked": isPicked, role: "checkbox" }
                : { "aria-checked": isPicked, role: "radio" })}
              className={offerStyles}
              disabled={answered}
              key={keyOf(offer)}
              onClick={() => {
                setPicked((others) => {
                  if (multiple) {
                    return isPicked
                      ? others.filter((other) => other !== offer)
                      : [...others, offer];
                  } else {
                    return [offer];
                  }
                });
              }}
              type="button"
            >
              <span className={pictureStyles}>
                <Picture offer={offer} />
              </span>
              <span className={wordsStyles}>
                <b className={nameStyles}>{nameOf(offer)}</b>
                <span className={detailStyles}>{detailFor(offer)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {offers.length === 0 && (
        <p className={noneStyles}>Nothing is open to pick.</p>
      )}
    </Sheet>
  );
};

/** What `offer` looks like, or an icon when it could not be drawn. */
const Picture = ({ offer: { pick, picture } }: { offer: Offer }) => {
  if (picture !== undefined) {
    return <img alt="" className={imageStyles} src={picture} />;
  }
  switch (pick.type) {
    case "browser_window":
      return <GlobeIcon aria-hidden size={32} />;
    case "monitor":
      return <MonitorIcon aria-hidden size={32} />;
    case "window":
      return <AppWindowIcon aria-hidden size={32} />;
  }
};

const keyOf = ({ pick }: Offer): string =>
  `${pick.type} ${pick.type === "monitor" ? pick.name : pick.id}`;

/** A lone screen needs no name to tell it apart. */
const nameFor = ({ pick, title }: Offer, screens: number): string => {
  if (pick.type === "monitor" && screens === 1) {
    return "Whole screen";
  } else {
    return title === "" ? "Untitled window" : title;
  }
};

const detailFor = ({ app, pick }: Offer): string | undefined => {
  switch (pick.type) {
    case "browser_window":
      return app ?? "Browser";
    case "monitor":
      return "Every window on it";
    case "window":
      return app;
  }
};

const yesTo = (
  verb: string,
  picked: readonly Offer[],
  nameOf: (offer: Offer) => string,
): string => {
  const [first, ...more] = picked;
  if (first === undefined) {
    return verb;
  } else if (more.length > 0) {
    return `${verb} ${picked.length.toString()} of these`;
  } else {
    const name = nameOf(first);
    return `${verb} ${name === "Whole screen" ? "whole screen" : name}`;
  }
};

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 3,
  overflowWrap: "anywhere",
});

const meansStyles = css({ fontSize: "md", marginBlockStart: 2 });

const noneStyles = css({ color: "muted", fontSize: "sm" });

const offersStyles = css({
  display: "grid",
  gap: 3,
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  marginBlockStart: 4.5,
  paddingBlockEnd: 1,
});

const offerStyles = css({
  "&:hover:not([aria-checked=true])": { backgroundColor: "fillSubtle" },
  "&[aria-checked=true]": {
    backgroundColor: "accentTint",
    borderColor: "accent",
  },
  alignContent: "start",
  background: "none",
  border: "2px solid transparent",
  borderRadius: "xl",
  color: "inherit",
  cursor: "pointer",
  display: "grid",
  font: "inherit",
  gap: 2,
  gridTemplateColumns: "minmax(0, 1fr)",
  padding: 2,
  textAlign: "start",
});

const pictureStyles = css({
  alignItems: "center",
  backgroundColor: "page",
  blockSize: 31,
  borderRadius: "md",
  color: "muted",
  display: "flex",
  justifyContent: "center",
  overflow: "hidden",
});

// All of it, so the user sees what they would share.
const imageStyles = css({
  blockSize: "full",
  inlineSize: "full",
  objectFit: "contain",
});

const wordsStyles = css({
  alignItems: "baseline",
  display: "flex",
  fontSize: "sm",
  gap: 2,
  paddingInline: 1,
});

const nameStyles = css({ fontWeight: "semibold", truncate: true });

const detailStyles = css({
  color: "muted",
  flexShrink: 0,
  maxInlineSize: "50%",
  truncate: true,
});
