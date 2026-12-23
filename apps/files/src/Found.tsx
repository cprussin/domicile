import { css } from "../styled-system/css";
import type { Entry } from "./entry";
import { crumbsOf, folderNameOf, parentOf } from "./place";
import { partsOf } from "./search";

/** What a search is shown with: its words, and the home its paths start at. */
export type Search = { home: string; words: readonly string[] };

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

/** Why a file was found: the line with a word in it, or where the file is. */
export const Reason = ({
  entry: { line, path },
  search: { home, words },
}: {
  entry: Entry;
  search: Search;
}) => (
  <span className={reasonStyles}>
    {line === undefined ? (
      crumbsOf(parentOf(path) ?? "/", home)
        .map(({ name }) => name)
        .join(" › ")
    ) : (
      <Marked text={line} words={words} />
    )}
  </span>
);

/** The folder a file was found in. */
export const Whereabouts = ({
  entry: { path },
  search: { home },
}: {
  entry: Entry;
  search: Search;
}) => (
  <span className={reasonStyles}>
    in {folderNameOf(parentOf(path) ?? "/", home)}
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
