import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { FilePdfIcon } from "@phosphor-icons/react/dist/ssr/FilePdf";

import type { ReactNode } from "react";

import { css } from "../styled-system/css";
import { flex, grid } from "../styled-system/patterns";
import type { Page } from "./documents";
import { FORMATS } from "./file-names";
import { readsText } from "./making";
import { bytesText } from "./measure";
import { plural } from "./plural";
import type { SaveSettings } from "./settings";
import type { PreparedPages } from "./usePrepared";

type Props = {
  pages: readonly Page[];
  noun: string;
  prepared: PreparedPages;
  save: SaveSettings;
  /** How many files Save makes. */
  files: number;
  /** Whether it is saving. */
  busy: boolean;
  /** Whether it can't save, as while scanning. */
  disabled: boolean;
  onSave: () => void;
  /** Where the pages can go besides a file. */
  children: ReactNode;
};

/** How large the files will be, and the button that saves them. */
export const SavePanel = ({
  busy,
  children,
  disabled,
  files,
  noun,
  onSave,
  pages,
  prepared,
  save,
}: Props) => (
  <footer className={panelStyles}>
    <span className={aboutStyles} role="status">
      <b className={sizeStyles}>{sizeLine({ noun, pages, prepared })}</b>
      <span>{aboutLine({ pages, prepared, save })}</span>
    </span>
    <Button
      beforeIcon={save.format === "pdf" ? <FilePdfIcon /> : undefined}
      disabled={disabled}
      focusableWhenDisabled
      loading={busy}
      onClick={onSave}
      size="lg"
      variant="accent"
    >
      {files > 1
        ? `Save ${String(files)} ${save.format === "text" ? "text files" : `${FORMATS[save.format]}s`}`
        : `Save ${save.format === "text" ? "text file" : FORMATS[save.format]}`}
    </Button>
    {children}
  </footer>
);

type About = Pick<Props, "pages" | "prepared">;

const sizeLine = ({
  noun,
  pages,
  prepared,
}: About & Pick<Props, "noun">): string => {
  const count = plural(pages.length, noun);
  return prepared.ready
    ? `${count}, ${bytesText(sum(pages, prepared, "bytes"))}`
    : count;
};

/** What was done to the pages, or is being done. */
const aboutLine = ({
  pages,
  prepared,
  save,
}: About & Pick<Props, "save">): string => {
  if (prepared.ready) {
    const plain = sum(pages, prepared, "plainBytes");
    const shrunk =
      sum(pages, prepared, "bytes") < plain * 0.95
        ? `Shrunk from ${bytesText(plain)}`
        : undefined;
    const said = [shrunk, textLine(pages, prepared)].filter(
      (part) => part !== undefined,
    );
    return capitalized(said.join(", "));
  } else {
    return readsText(save) ? "Reading the text…" : "Making it smaller…";
  }
};

/** What came of reading the text. */
const textLine = (
  pages: readonly Page[],
  prepared: PreparedPages,
): string | undefined => {
  const came = pages.map((page) => prepared.of(page)?.text);
  if (came.includes("no_reader")) {
    return "install Tesseract to make text searchable";
  } else if (came.includes("no_language")) {
    return "Tesseract lacks this language";
  } else {
    return came.includes("read") ? "text is searchable" : undefined;
  }
};

const sum = (
  pages: readonly Page[],
  prepared: PreparedPages,
  what: "bytes" | "plainBytes",
): number =>
  pages.reduce((all, page) => all + (prepared.of(page)?.[what] ?? 0), 0);

const capitalized = (text: string): string =>
  text.slice(0, 1).toUpperCase() + text.slice(1);

const panelStyles = grid({
  "@media (max-width: 54rem)": {
    backgroundColor: "page",
    insetBlockEnd: 0,
    position: "sticky",
  },
  borderBlockStart: "1px solid {colors.divider}",
  gap: 3,
  padding: 4,
});

const aboutStyles = flex({
  color: "muted",
  direction: "column",
  fontSize: "ui",
  gap: 0.5,
  // So it holds still while the pages are made ready.
  minBlockSize: 9,
});

const sizeStyles = css({
  color: "foreground",
  fontSize: "sm",
  fontVariantNumeric: "tabular-nums",
  fontWeight: "medium",
});
