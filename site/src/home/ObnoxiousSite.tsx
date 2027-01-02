"use client";

import { Switch } from "@domicile-desktop/sdk-component-library/Switch";
import type { ReactNode } from "react";
import { useState } from "react";

import { css, cx } from "../../styled-system/css";

/** What the page below tries to load from other sites. */
const BLOCKED = 23;

const POPUPS = [
  "Congratulations! You are the 1,000,000th visitor in the last minute.",
  "Your bananas may be out of date. Scan now?",
  "Are you sure you want to close this popup? Here it is again.",
  "A prince has left you 400 loaves. He needs your PIN.",
  "You seem to enjoy popups. Popups like this one.",
] as const;

/**
 * A made-up website at its worst, with a shield to turn on. It gets rid only
 * of what Domicile's own shield does on Standard: ads and their popups, cookie
 * banners, and what links say about where you came from. The site's own
 * newsletter box stays, as it would.
 */
export const ObnoxiousSite = () => {
  const [on, setOn] = useState(false);
  const [popups, setPopups] = useState(1);
  const annoy = () => {
    setPopups(Math.min(popups + 1, POPUPS.length));
  };
  return (
    <figure className={figureStyles}>
      <div className={windowStyles} data-on={on}>
        <div className={barStyles}>
          <span className={addressStyles}>the-daily-loaf.example</span>
          <span aria-live="polite" className={countStyles}>
            {on ? `${BLOCKED.toString()} ads and trackers blocked` : ""}
          </span>
          <span className={switchStyles} data-on={on}>
            <Switch
              checked={on}
              label="Shield"
              onCheckedChange={(next) => {
                setOn(next);
                setPopups(1);
              }}
            />
          </span>
        </div>
        <div className={pageStyles}>
          <div className={bannerAdStyles} hidden={on}>
            <strong>HOT SINGLE-ORIGIN BEANS IN YOUR AREA</strong>
            <span>They want to meet your grinder</span>
          </div>
          <article className={articleStyles}>
            <p className={mastheadStyles}>The Daily Loaf</p>
            <h3 className={headlineStyles}>
              This banana bread has three ingredients. Number two will shock
              you.
            </h3>
            <p>
              Mash three ripe bananas. Stir in two cups of flour and a stick of
              melted butter. Bake for an hour. That&apos;s the recipe. It was
              always this short.
            </p>
            <p className={linkStyles}>
              Next: <b>Is toast bread again?</b>
              <br />
              <code>
                crumbs.example/toast
                <span className={trackingStyles} hidden={on}>
                  ?fbclid=IwAR0knows-you-like-bananas&amp;gclid=and-where-you-live
                </span>
              </code>
            </p>
            <p className={newsletterStyles}>
              <b>Get our newsletter.</b> Bread news, hourly.
            </p>
          </article>
          <Junk at="side" gone={on}>
            <small>Advertisement</small>
            <strong>Doctors hate this one weird loaf</strong>
            <JunkButton onPress={annoy}>Learn nothing</JunkButton>
          </Junk>
          <Junk at="video" gone={on}>
            <span className={playStyles}>▶</span>
            <small>Ad 1 of 9. You can skip in 14:59.</small>
            <JunkButton onPress={annoy}>✕</JunkButton>
          </Junk>
          {POPUPS.slice(0, popups).map((text, index) => (
            <Junk at="popup" gone={on} index={index} key={text}>
              <span className={popupBarStyles}>
                totally-not-a-popup.example
                <JunkButton onPress={annoy}>✕</JunkButton>
              </span>
              <strong>{text}</strong>
              <JunkButton onPress={annoy}>Claim</JunkButton>
            </Junk>
          ))}
          <Junk at="cookies" gone={on}>
            <span>
              <strong>We value your privacy.</strong> So do our 1,482 partners,
              at about $0.0004.
            </span>
            <span className={choicesStyles}>
              <JunkButton onPress={annoy}>Accept all</JunkButton>
              <small>Reject (allow 30 to 45 business days)</small>
            </span>
          </Junk>
        </div>
      </div>
      <figcaption className={captionStyles}>
        {on
          ? "The newsletter box is the site's own, so it stays. On Domicile, right-click it and choose Hide this…"
          : "A made-up site, but you've been there. Turn the shield on."}
      </figcaption>
    </figure>
  );
};

/** Something the shield gets rid of, over the page. */
const Junk = ({
  at,
  children,
  gone,
  index = 0,
}: {
  at: "cookies" | "popup" | "side" | "video";
  children: ReactNode;
  gone: boolean;
  /** Which popup of the pile. */
  index?: number;
}) => (
  <div
    className={cx(junkStyles, AT[at])}
    data-gone={gone}
    inert={gone}
    style={
      at === "popup"
        ? {
            insetBlockStart: `${(18 + index * 9).toString()}%`,
            insetInlineStart: `${(6 + index * 8).toString()}%`,
          }
        : undefined
    }
  >
    {children}
  </div>
);

/** Every button of theirs does the same thing: it opens another popup. */
const JunkButton = ({
  children,
  onPress,
}: {
  children: string;
  onPress: () => void;
}) => (
  <button
    aria-label={children === "✕" ? "Close" : undefined}
    className={junkButtonStyles}
    onClick={onPress}
    type="button"
  >
    {children}
  </button>
);

const figureStyles = css({ display: "grid", gap: 3, margin: 0 });
const captionStyles = css({ color: "muted" });
const windowStyles = css({
  "&[data-on=true]": { borderColor: "accent" },
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  overflow: "hidden",
});
const barStyles = css({
  alignItems: "center",
  display: "flex",
  gap: 3,
  paddingBlock: 2,
  paddingInline: 3,
});
const addressStyles = css({
  backgroundColor: "background",
  borderRadius: "md",
  color: "muted",
  flexGrow: 1,
  fontSize: "sm",
  minInlineSize: 0,
  overflow: "hidden",
  paddingBlock: 1,
  paddingInline: 3,
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
const countStyles = css({
  color: "muted",
  display: { base: "none", md: "inline" },
  fontSize: "sm",
});
const switchStyles = css({
  "&[data-on=false]": {
    _motionSafe: { animation: "nudge 2.4s ease-in-out infinite" },
    borderColor: "accent",
  },
  borderColor: "transparent",
  borderRadius: "full",
  borderWidth: "1px",
  fontWeight: "semibold",
  paddingBlock: 1,
  paddingInline: 3,
});

// The site: paper, in both themes.
const pageStyles = css({
  "& b, & strong": { fontWeight: "bold" },
  backgroundColor: "amber.50",
  blockSize: { base: "36rem", md: "27rem" },
  color: "neutral.900",
  overflow: "hidden",
  position: "relative",
});
const bannerAdStyles = css({
  _hidden: { display: "none" },
  alignContent: "center",
  backgroundImage:
    "linear-gradient(90deg, {colors.rose.600}, {colors.amber.500})",
  blockSize: 20,
  color: "white",
  display: "grid",
  textAlign: "center",
});
const articleStyles = css({
  display: "grid",
  gap: 3,
  marginInline: "auto",
  maxInlineSize: "xl",
  padding: 6,
});
const mastheadStyles = css({
  borderBlockEndColor: "neutral.900",
  borderBlockEndWidth: "2px",
  fontFamily: "serif",
  fontSize: "sm",
  letterSpacing: "wide",
  paddingBlockEnd: 1,
  textAlign: "center",
});
const headlineStyles = css({
  fontFamily: "serif",
  fontSize: "2xl",
  fontWeight: "bold",
  lineHeight: "tight",
});
const linkStyles = css({
  "& code": {
    color: "blue.700",
    fontFamily: "code",
    fontSize: "xs",
    overflowWrap: "anywhere",
  },
  fontSize: "sm",
});
const trackingStyles = css({
  _hidden: { display: "none" },
  backgroundColor: "rose.200",
  color: "rose.800",
});
const newsletterStyles = css({
  backgroundColor: "amber.100",
  borderRadius: "md",
  fontSize: "sm",
  padding: 3,
});

const junkStyles = css({
  "&[data-gone=true]": {
    opacity: 0,
    transform: "scale(0.6) rotate(6deg)",
  },
  boxShadow: "xl",
  position: "absolute",
  transition:
    "opacity {durations.normal} {easings.in}, transform {durations.normal} {easings.in}",
});
const junkButtonStyles = css({
  backgroundColor: "neutral.900",
  borderRadius: "sm",
  color: "white",
  cursor: "pointer",
  fontSize: "sm",
  fontWeight: "bold",
  paddingBlock: 0.5,
  paddingInline: 2,
  whiteSpace: "nowrap",
});
const AT = {
  cookies: css({
    alignItems: "center",
    backgroundColor: "blue.700",
    color: "white",
    display: "flex",
    flexWrap: "wrap",
    gap: 3,
    insetBlockEnd: 0,
    insetInline: 0,
    justifyContent: "space-between",
    padding: 4,
  }),
  popup: css({
    backgroundColor: "white",
    borderColor: "neutral.900",
    borderWidth: "2px",
    display: "grid",
    gap: 3,
    inlineSize: 64,
    justifyItems: "center",
    paddingBlockEnd: 4,
    textAlign: "center",
  }),
  side: css({
    backgroundColor: "lime.300",
    display: "grid",
    gap: 3,
    inlineSize: 44,
    insetBlockStart: 24,
    insetInlineEnd: 3,
    padding: 4,
    textAlign: "center",
  }),
  video: css({
    alignItems: "center",
    backgroundColor: "neutral.900",
    color: "white",
    display: "grid",
    gap: 2,
    inlineSize: 60,
    insetBlockEnd: 24,
    insetInlineEnd: 6,
    justifyItems: "center",
    padding: 4,
  }),
} as const;
const playStyles = css({ fontSize: "3xl", lineHeight: "none" });
const popupBarStyles = css({
  alignItems: "center",
  backgroundColor: "neutral.300",
  display: "flex",
  fontSize: "xs",
  inlineSize: "full",
  justifyContent: "space-between",
  padding: 1,
  paddingInlineStart: 2,
});
const choicesStyles = css({ alignItems: "center", display: "flex", gap: 3 });
