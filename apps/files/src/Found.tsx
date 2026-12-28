import { css } from "../styled-system/css";
import type { Entry } from "./entry";
import type { Crumb } from "./place";
import { crumbsOf, folderNameOf, parentOf } from "./place";
import { partsOf } from "./search";

/** What a search is shown with: its words, and the roots its paths start at. */
export type Search = { roots: readonly Crumb[]; words: readonly string[] };

export const hasWords = (search: Search | undefined): boolean =>
  search !== undefined && search.words.length > 0;

/** `text` with each of `words` marked. */
export const Marked = ({
  text,
  words,
}: {
  text: string;
  words: readonly string[];
}) =>
  partsOf(text, words).map((part, index) =>
    index % 2 === 1 ? (
      <mark className={markStyles} key={`${index} ${part}`}>
        {part}
      </mark>
    ) : (
      part
    ),
  );

/** Where a file is, and the line with a word in it if that is why it was found. */
export const Reason = ({
  entry: { line, path },
  search: { roots, words },
}: {
  entry: Entry;
  search: Search;
}) => (
  <span className={reasonStyles}>
    {line === undefined ? (
      crumbsOf(parentOf(path) ?? "/", roots)
        .map(({ name }) => name)
        .join(" › ")
    ) : (
      <>
        {folderNameOf(parentOf(path) ?? "/", roots)} ·{" "}
        <Marked text={line} words={words} />
      </>
    )}
  </span>
);

/** The folder a file was found in. */
export const Whereabouts = ({
  entry: { path },
  search: { roots },
}: {
  entry: Entry;
  search: Search;
}) => (
  <span className={reasonStyles}>
    in {folderNameOf(parentOf(path) ?? "/", roots)}
  </span>
);

const markStyles = css({
  backgroundColor: "accentTint",
  borderRadius: "xs",
  color: "inherit",
  fontWeight: "medium",
});

const reasonStyles = css({
  color: "muted",
  display: "block",
  fontSize: "xs",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
