// What a tab strip's "+" opens, from the `newTab` options.

/** The page the "blank page" choice opens. */
const BLANK_PAGE = "about:blank";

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
 * before typing one changes nothing.
 */
export const newTabPage = ({
  address,
  opens,
}: NewTabOptions): string | undefined => {
  switch (opens) {
    case "launcher": {
      return undefined;
    }
    case "blank page": {
      return BLANK_PAGE;
    }
    case "address": {
      return address === "" ? undefined : address;
    }
  }
};
