import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { Ref } from "react";

import { css } from "../styled-system/css";
import { flex, vstack } from "../styled-system/patterns";
import { longDate } from "./day";

type Props = {
  /** The day the list starts at, unless it starts at the newest. */
  day: number | undefined;
  /** The heading, which takes focus from a button that goes once pressed. */
  heading: Ref<HTMLHeadingElement>;
  onClearData: () => void;
  onImport: () => void;
  onDay: (day: number | undefined) => void;
  onSite: (site: string | undefined) => void;
  /** The one site listed, unless every site is. */
  site: string | undefined;
};

/** What the list shows, the ways back to all of it, and "Clear browsing data". */
export const Header = ({
  day,
  heading,
  onClearData,
  onDay,
  onImport,
  onSite,
  site,
}: Props) => (
  <header className={headerStyles}>
    <div className={titlesStyles}>
      <h1 className={titleStyles} ref={heading} tabIndex={-1}>
        {site ?? "History"}
      </h1>
      {day !== undefined && (
        <p className={noteStyles}>{longDate(day)} and earlier</p>
      )}
    </div>
    {day !== undefined && (
      <Button
        onClick={() => {
          onDay(undefined);
        }}
        size="sm"
        variant="ghost"
      >
        Show newest
      </Button>
    )}
    {site !== undefined && (
      <Button
        onClick={() => {
          onSite(undefined);
        }}
        size="sm"
        variant="ghost"
      >
        Show every site
      </Button>
    )}
    <Button onClick={onImport} size="sm" variant="ghost">
      Import
    </Button>
    <Button onClick={onClearData} size="sm" variant="outline">
      Clear browsing data
    </Button>
  </header>
);

const headerStyles = flex({
  align: "center",
  gap: 2,
  marginBlockEnd: 7,
  minBlockSize: 9,
  wrap: "wrap",
});

const titlesStyles = vstack({
  alignItems: "start",
  flexGrow: 1,
  gap: 1,
  minInlineSize: 0,
});

const titleStyles = css({
  color: "foreground",
  fontSize: "2xl",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
  outline: "none",
  overflowWrap: "anywhere",
});

const noteStyles = css({ color: "muted", fontSize: "ui", margin: 0 });
