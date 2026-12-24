import { SearchField } from "@domicile-desktop/sdk-component-library/SearchField";

type Props = {
  onDone: () => void;
  /** Goes on to what it found. */
  onFinds: () => void;
  onText: (text: string) => void;
  text: string;
};

/**
 * Finds files. Down or Enter goes on to what it found, and Escape ends the
 * search.
 */
export const SearchBox = ({ onDone, onFinds, onText, text }: Props) => (
  <SearchField
    hotkey
    label="Search files"
    onKeyDown={(event) => {
      const { currentTarget, key } = event;
      if (key === "Escape") {
        event.preventDefault();
        currentTarget.blur();
        onDone();
      } else if (key === "ArrowDown" || key === "Enter") {
        currentTarget.blur();
        onFinds();
      }
    }}
    onSearch={onText}
    placeholder="Search"
    search={text}
    slash={false}
  />
);
