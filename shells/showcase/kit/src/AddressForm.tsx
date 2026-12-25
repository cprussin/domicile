import { useEffect, useRef, useState } from "react";

import type { PageState } from "./page-state";
import { shownAddress } from "./page-state";

/** A page's address, whole while the user edits it. */
export const AddressForm = ({ page }: { page: PageState }) => {
  const { addressAsks, url, visit } = page;
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (addressAsks > 0) {
      field.current?.focus();
      field.current?.select();
    }
  }, [addressAsks]);
  return (
    <form
      data-address=""
      onSubmit={(event) => {
        event.preventDefault();
        setTyped(undefined);
        visit(typed ?? url);
      }}
    >
      <input
        aria-label="Address"
        autoComplete="off"
        onBlur={() => {
          setTyped(undefined);
        }}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onFocus={() => {
          setTyped(url);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.currentTarget.blur();
          }
        }}
        ref={field}
        spellCheck={false}
        value={typed ?? shownAddress(url)}
      />
    </form>
  );
};
