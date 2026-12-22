import { GlobeSimpleIcon } from "@phosphor-icons/react/dist/ssr/GlobeSimple";
import { useId } from "react";

import { css } from "../styled-system/css";
import { flex, hstack, stack } from "../styled-system/patterns";
import { Calendar } from "./Calendar";
import type { Site } from "./sites";

export type FiltersProps = {
  /** The day the list starts at, unless it starts at the newest. */
  day: number | undefined;
  onDay: (day: number | undefined) => void;
  onSite: (site: string | undefined) => void;
  /** The one site listed, unless every site is. */
  site: string | undefined;
  sites: readonly Site[];
  /** Local midnight today. */
  today: number;
  /** The days known to have visits. */
  visited: ReadonlySet<number>;
};

/** A calendar that moves the list to a day, and the sites that narrow it. */
export const Filters = ({
  day,
  onDay,
  onSite,
  site,
  sites,
  today,
  visited,
}: FiltersProps) => {
  const headingId = useId();
  return (
    <div className={rootStyles}>
      <Calendar onPick={onDay} picked={day} today={today} visited={visited} />
      {sites.length > 0 && (
        <section aria-labelledby={headingId} className={sitesStyles}>
          <h2 className={headingStyles} id={headingId}>
            Sites
          </h2>
          <ul className={listStyles}>
            {sites.map(({ count, favicon, site: name }) => (
              <li key={name}>
                <button
                  aria-pressed={name === site}
                  className={siteStyles}
                  onClick={() => {
                    onSite(name === site ? undefined : name);
                  }}
                  type="button"
                >
                  {favicon === undefined ? (
                    <GlobeSimpleIcon className={iconStyles} />
                  ) : (
                    <img alt="" className={iconStyles} src={favicon} />
                  )}
                  <span className={nameStyles}>{name}</span>
                  <span aria-hidden className={countStyles}>
                    {count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

const rootStyles = stack({ gap: 5 });

const sitesStyles = stack({ gap: 1 });

const headingStyles = css({
  color: "muted",
  fontSize: "ui",
  fontWeight: "medium",
  margin: 0,
  paddingInline: 2.5,
});

const listStyles = flex({
  direction: "column",
  gap: 0.5,
  listStyle: "none",
  margin: 0,
  padding: 0,
});

const siteStyles = hstack({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "&[aria-pressed=true]": {
    backgroundColor: "accentTint",
    fontWeight: "medium",
  },
  backgroundColor: { _hover: "fillSubtle", base: "transparent" },
  blockSize: 8,
  borderRadius: "lg",
  borderStyle: "none",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  fontSize: "ui",
  gap: 2.5,
  inlineSize: "100%",
  paddingInline: 2.5,
  textAlign: "start",
});

const iconStyles = css({
  blockSize: 4,
  borderRadius: "xs",
  color: "muted",
  flexShrink: 0,
  inlineSize: 4,
});

const nameStyles = css({
  flexGrow: 1,
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

const countStyles = css({
  color: "muted",
  fontVariantNumeric: "tabular-nums",
  fontWeight: "normal",
});
