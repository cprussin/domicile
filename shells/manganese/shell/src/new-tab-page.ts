// What a tab strip's "+" opens, from the `newTab` options.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";

/** The page the "blank page" choice opens. */
const BLANK_PAGE = "about:blank";

/** The schemes an address "+" opens may have, as `URL` gives `protocol`. */
const SCHEMES: ReadonlySet<string> = new Set([
  "about:",
  "file:",
  "http:",
  "https:",
]);

/** The `newTab` options, as the shell reads them. */
export type NewTabOptions = {
  /** The page "address" opens, such as an `https:` or `file:` address. */
  readonly address: string;
  /** What "+" opens. */
  readonly opens: "launcher" | "blank page" | "address";
};

/**
 * The page a strip's "+" opens under `options`, or `undefined` for the
 * launcher. An address left empty keeps the launcher, so choosing "address"
 * before typing one changes nothing. An address "+" cannot open is an error
 * that says why.
 */
export const newTabPage = ({
  address,
  opens,
}: NewTabOptions): Result<string | undefined, string> => {
  switch (opens) {
    case "launcher": {
      return Ok(undefined);
    }
    case "blank page": {
      return Ok(BLANK_PAGE);
    }
    case "address": {
      return address === "" ? Ok(undefined) : checkedAddress(address);
    }
  }
};

/**
 * `address`, or why "+" cannot open it: it must be a URL with one of
 * `SCHEMES`, with no spaces around it. `URL` drops those before it parses,
 * so an address with them would pass the check yet reach the engine as
 * typed.
 */
const checkedAddress = (address: string): Result<string, string> => {
  if (address.trim() !== address) {
    return Err(`${JSON.stringify(address)} has spaces around it`);
  }
  const url = URL.parse(address);
  if (url === null) {
    return Err(`${JSON.stringify(address)} is not an address`);
  } else if (SCHEMES.has(url.protocol)) {
    return Ok(address);
  } else {
    return Err(
      `${JSON.stringify(address)} is not an http:, https:, file: or about: address`,
    );
  }
};
