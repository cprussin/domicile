import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import type { KeyboardEvent } from "react";
import { useId } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { dayLabel } from "./day";
import type { Day } from "./entries";
import { HistoryRow } from "./HistoryRow";
import type { Entry } from "./history-page";

type Props = {
  days: readonly Day[];
  leaving: ReadonlySet<string>;
  /** The row whose menu is open. */
  menuFor: string | undefined;
  now: number;
  onLeft: (id: string) => void;
  onMenu: (entry: Entry, at: Point) => void;
  onOpenInNewWindow: (entry: Entry) => void;
  onToggle: (id: string, shift: boolean) => void;
  search: string;
  selected: ReadonlySet<string>;
};

/**
 * The rows under their days.
 *
 * Up and Down (or K and J) move between rows, Home and End to the ends, and
 * Space checks the row with focus.
 */
export const HistoryList = ({ days, now, ...rowProps }: Props) => (
  // biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: the keys move focus between the rows' links, which handle everything else
  <div
    className={listStyles}
    onKeyDown={(event) => {
      handleKey(event, rowProps.onToggle);
    }}
  >
    {days.map((day) => (
      <DaySection day={day} key={day.day} now={now} {...rowProps} />
    ))}
  </div>
);

type DaySectionProps = Omit<Props, "days"> & { day: Day };

const DaySection = ({
  day,
  leaving,
  menuFor,
  now,
  search,
  selected,
  ...handlers
}: DaySectionProps) => {
  const headingId = useId();
  const { date, relative } = dayLabel(day.day, now);
  return (
    <section aria-labelledby={headingId} className={sectionStyles}>
      <h2
        className={headingStyles}
        data-relative={relative === undefined ? undefined : ""}
        id={headingId}
      >
        {relative !== undefined && (
          <>
            {relative} <span className={separatorStyles}>- </span>
          </>
        )}
        <span className={dateStyles}>{date}</span>
      </h2>
      <ul className={cardStyles}>
        {day.entries.map((entry, index) => (
          <HistoryRow
            entry={entry}
            index={index}
            key={entry.id}
            leaving={leaving.has(entry.id)}
            menuOpen={menuFor === entry.id}
            search={search}
            selected={selected.has(entry.id)}
            {...handlers}
          />
        ))}
      </ul>
    </section>
  );
};

const listStyles = flex({
  direction: "column",
  gap: 7,
});

const sectionStyles = css({
  animation: "rise {durations.slower} {easings.outQuart} backwards",
});

const headingStyles = css({
  color: "foreground",
  fontSize: "md",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
  marginBlockEnd: 2.5,
});

const dateStyles = css({
  "[data-relative] > &": {
    color: "muted",
    fontSize: "ui",
    fontWeight: "normal",
    letterSpacing: "normal",
    marginInlineStart: 1,
  },
});

const separatorStyles = css({ srOnly: true });

const cardStyles = css({
  backgroundColor: "raised",
  border: "1px solid {colors.divider}",
  borderRadius: "xl",
  display: "flex",
  flexDirection: "column",
  listStyle: "none",
  margin: 0,
  padding: 1.5,
});

/** Moves focus between row links, or checks the row with focus. */
const handleKey = (
  event: KeyboardEvent<HTMLElement>,
  onToggle: (id: string, shift: boolean) => void,
) => {
  const links = [
    ...event.currentTarget.querySelectorAll<HTMLAnchorElement>(
      "li:not([data-leaving]) [data-row-link]",
    ),
  ];
  const targets: readonly EventTarget[] = links;
  const index = targets.indexOf(event.target);
  if (index !== -1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
    const step = keyTarget(event.key, links, index);
    if (step !== undefined) {
      event.preventDefault();
      step.focus();
      step.scrollIntoView({ block: "nearest" });
    } else if (event.key === " ") {
      event.preventDefault();
      onToggle(rowId(links[index]), event.shiftKey);
    }
  }
};

/** The link `key` moves to from `links[index]`, if it is a moving key. */
const keyTarget = (
  key: string,
  links: HTMLAnchorElement[],
  index: number,
): HTMLAnchorElement | undefined => {
  switch (key) {
    case "ArrowDown":
    case "j":
      return links[Math.min(index + 1, links.length - 1)];
    case "ArrowUp":
    case "k":
      return links[Math.max(index - 1, 0)];
    case "Home":
      return links[0];
    case "End":
      return links.at(-1);
    default:
      return undefined;
  }
};

/** The id of the row `link` is in. */
const rowId = (link: HTMLAnchorElement | undefined): string => {
  const id = link?.closest<HTMLElement>("[data-entry-id]")?.dataset.entryId;
  if (id === undefined) {
    throw new Error("a row link outside a row");
  } else {
    return id;
  }
};
