import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import type { ReactNode } from "react";
import { Fragment, useEffect, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex, hstack } from "../styled-system/patterns";
import { Fold } from "./Fold";
import { OptionRowView } from "./OptionRowView";
import type { OptionRow } from "./option-row";
import { matching, Section } from "./option-row";

type Props = {
  rows: readonly OptionRow[];
  /** The groups in the open. A search finds the other rows too. */
  sections: readonly Section[];
  area?: ReactNode;
  levels?: ReactNode;
  /** The scanner's own page of rarely used rows, if it is shown. */
  advanced?: Advanced | undefined;
};

type Advanced = {
  /** The driver's options as a shell command, copied on request. */
  onCopyCommand: () => void;
  copied: boolean;
};

/**
 * Every setting: the everyday ones in the open, the rest in folds and under
 * Advanced, and a search that finds any of them.
 */
export const Inspector = ({
  advanced,
  area,
  levels,
  rows,
  sections,
}: Props) => {
  const [query, setQuery] = useState("");
  const [inAdvanced, setInAdvanced] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key === "/" && !isTyping()) {
        event.preventDefault();
        search.current?.focus();
      }
    };
    addEventListener("keydown", focusSearch);
    return () => {
      removeEventListener("keydown", focusSearch);
    };
  }, []);

  const goTo = (page: boolean) => {
    setInAdvanced(page);
    scroller.current?.scrollTo(0, 0);
  };

  const list = (listed: readonly OptionRow[], placed = false) =>
    listed.map((row) => (
      <OptionRowView
        area={area}
        key={row.id}
        levels={levels}
        place={placed ? (row.fold ?? TITLES[row.section]) : undefined}
        row={row}
      />
    ));
  const section = (at: Section) => {
    const inSection = rows.filter((row) => row.section === at);
    const folds = [...new Set(inSection.map(({ fold }) => fold))].filter(
      (fold) => fold !== undefined,
    );
    return (
      <RowGroup title={TITLES[at]}>
        {list(inSection.filter(({ fold }) => fold === undefined))}
        {folds.map((fold) => (
          <Fold key={fold} title={fold}>
            {list(inSection.filter((row) => row.fold === fold))}
          </Fold>
        ))}
      </RowGroup>
    );
  };

  const body = () => {
    if (query.trim() !== "") {
      const found = matching(rows, query);
      return found.length === 0 ? (
        <p className={noteStyles}>No option matches “{query.trim()}”.</p>
      ) : (
        <RowGroup title="Found">{list(found, true)}</RowGroup>
      );
    } else if (inAdvanced && advanced !== undefined) {
      return (
        <>
          <header className={advancedHeadStyles}>
            <IconButton
              label="Back"
              onClick={() => {
                goTo(false);
              }}
            >
              <ArrowLeftIcon size={14} />
            </IconButton>
            <h2 className={advancedTitleStyles}>Advanced</h2>
          </header>
          {grouped(rows.filter((row) => row.section === Section.Advanced)).map(
            ([title, group]) => (
              <RowGroup key={title} title={title}>
                {list(group)}
              </RowGroup>
            ),
          )}
          <RowGroup
            end={
              <Button
                onClick={advanced.onCopyCommand}
                size="xs"
                variant="ghost"
              >
                {advanced.copied ? "Copied" : "Copy as a command"}
              </Button>
            }
            note="Every option the scanner reports, by its driver's name."
            title="Driver options"
          >
            {list(rows.filter((row) => row.section === Section.Driver))}
          </RowGroup>
        </>
      );
    } else {
      return (
        <>
          {sections.map((at) => (
            <Fragment key={at}>{section(at)}</Fragment>
          ))}
          {advanced !== undefined && (
            <RowGroup>
              <button
                className={advancedStyles}
                onClick={() => {
                  goTo(true);
                }}
                type="button"
              >
                <span className={advancedTextStyles}>
                  Advanced
                  <span className={hintStyles}>
                    Preview, lamp, exposure and the driver's options
                  </span>
                </span>
                <CaretRightIcon size={14} />
              </button>
            </RowGroup>
          )}
        </>
      );
    }
  };

  return (
    <div className={rootStyles} ref={scroller}>
      <Input
        aria-label="Find an option"
        clearable
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setQuery("");
          }
        }}
        placeholder="Find an option"
        prefixIcon={<MagnifyingGlassIcon />}
        ref={search}
        size="sm"
        suffixIcon={query === "" ? <Kbd>/</Kbd> : undefined}
        value={query}
      />
      {body()}
    </div>
  );
};

/** Whether a field has the keyboard, so `/` is typed into it. */
const isTyping = (): boolean =>
  document.activeElement instanceof HTMLInputElement &&
  document.activeElement.type !== "radio";

/** The rows by fold, in the order the folds come. */
const grouped = (rows: readonly OptionRow[]): [string, OptionRow[]][] => {
  const titles = [...new Set(rows.map(({ fold = "" }) => fold))];
  return titles.map((title) => [
    title,
    rows.filter(({ fold = "" }) => fold === title),
  ]);
};

const TITLES: Record<Section, string> = {
  [Section.Scan]: "Scan",
  [Section.Look]: "Look",
  [Section.Save]: "Save",
  [Section.Advanced]: "Advanced",
  [Section.Driver]: "Driver options",
};

const rootStyles = flex({
  "& > *": { flexShrink: 0 },
  direction: "column",
  flex: "1 1 0",
  gap: 6,
  minBlockSize: 0,
  overflowY: "auto",
  padding: 4,
});

const noteStyles = css({ color: "muted", fontSize: "sm", margin: 0 });

const advancedHeadStyles = hstack({ gap: 1, marginInlineStart: -1.5 });

const advancedTitleStyles = css({
  fontSize: "md",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
});

const advancedStyles = flex({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  align: "center",
  background: "none",
  borderRadius: "md",
  borderStyle: "none",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  fontSize: "sm",
  justify: "space-between",
  padding: 0,
  textAlign: "start",
});

const advancedTextStyles = flex({ direction: "column", gap: 0.5 });

const hintStyles = css({ color: "muted", fontSize: "ui" });
