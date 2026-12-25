import { shortcutKey } from "@domicile-desktop/sdk/shortcut-key";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { useEffect, useRef } from "react";

type Props = {
  onSearch: (text: string) => void;
  search: string;
};

/**
 * Searches the history. `/` and Ctrl+F focus it; Escape clears it, or leaves
 * it when it is empty.
 */
export const SearchField = ({ onSearch, search }: Props) => {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (isSearchKey(event)) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    document.addEventListener("keydown", focusSearch);
    return () => {
      document.removeEventListener("keydown", focusSearch);
    };
  }, []);
  return (
    <Input
      aria-label="Search history"
      clearable
      enterKeyHint="search"
      onChange={(event) => {
        onSearch(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (search === "") {
            event.currentTarget.blur();
          } else {
            onSearch("");
          }
        }
      }}
      placeholder="Search history"
      prefixIcon={<MagnifyingGlassIcon />}
      ref={input}
      role="searchbox"
      size="sm"
      spellCheck={false}
      suffixIcon={search === "" ? <Kbd>/</Kbd> : undefined}
      value={search}
    />
  );
};

/** `/` outside a text field, or Ctrl+F anywhere. */
const isSearchKey = (event: KeyboardEvent): boolean =>
  (shortcutKey(event) === "f" && (event.ctrlKey || event.metaKey)) ||
  (event.key === "/" &&
    !(event.target instanceof HTMLInputElement) &&
    !(event.target instanceof HTMLTextAreaElement));
