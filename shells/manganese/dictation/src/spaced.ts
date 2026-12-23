import type { Surrounding } from "@domicile-desktop/sdk/screen-keyboard";

/**
 * `said` as it goes in at the cursor: after a space when it follows a word or
 * a sentence, so one dictation after another does not run into it. An editor
 * that says nothing of its text, such as a terminal, gets the space when `said`
 * follows another dictation in its window.
 */
export const spaced = (
  said: string,
  surrounding: Surrounding | undefined,
  follows: boolean,
): string => {
  const apart =
    surrounding === undefined
      ? follows
      : FOLLOWED_BY_SPACE.test(beforeCursor(surrounding));
  return apart ? ` ${said}` : said;
};

/** The text before the cursor or the selection, which typing replaces. */
const beforeCursor = ({ anchor, cursor, text }: Surrounding): string =>
  new TextDecoder().decode(
    new TextEncoder().encode(text).slice(0, Math.min(anchor, cursor)),
  );

/** Ends in a letter, a digit, or what closes a sentence or a clause. */
const FOLLOWED_BY_SPACE = /[\p{L}\p{N}.,;:!?…)\]}"”’%]$/u;
