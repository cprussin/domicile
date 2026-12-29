// Extensions that take what is typed after a keyword of theirs, such as `gh`
// (`chrome.omnibox`).

import { z } from "zod";

/** An extension's keyword, as the page's profile has it. */
export type ExtensionKeyword = {
  /**
   * What the extension does with the text, whose place `%s` marks; empty when
   * it does not say.
   */
  readonly description: string;
  readonly id: string;
  readonly keyword: string;
  /** The extension's name. */
  readonly name: string;
};

/** What an extension offers for the text typed after its keyword. */
export type ExtensionSuggestions = {
  /** {@link ExtensionKeyword.description} for this text. */
  readonly description: string;
  readonly suggestions: readonly {
    /** What the extension hears when this one is taken. */
    readonly content: string;
    readonly description: string;
  }[];
};

/** A line handed to an extension. */
export type ExtensionLine = {
  readonly extension: ExtensionKeyword;
  /** What follows the keyword. */
  readonly text: string;
};

/** Typing to the extensions of one page. */
export type ExtensionTyping = {
  /** Hands extension `id` the `text` the user pressed Enter on. */
  enter: (id: string, text: string) => void;
  /** The page's keywords. Of two that are the same, the first counts. */
  list: () => Promise<readonly ExtensionKeyword[]>;
  /** Tells the extension typed to that the user left without Enter. */
  stop: () => void;
  /**
   * Tells extension `id` that `text` is typed. It answers in its own time, and
   * with nothing once there is newer text.
   */
  suggest: (id: string, text: string) => Promise<ExtensionSuggestions>;
};

/** `view`'s extensions, or nothing from an engine without their keywords. */
export const extensionTypingFor = (
  view: HTMLWebViewElement,
): ExtensionTyping | undefined =>
  "extensionKeywords" in view
    ? {
        enter: (id, text) => {
          view.enterToExtension(id, text);
        },
        list: async () => keywordsSchema.parse(await view.extensionKeywords()),
        stop: () => {
          view.stopTypingToExtension();
        },
        suggest: async (id, text) =>
          suggestionsSchema.parse(await view.suggestFromExtension(id, text)),
      }
    : undefined;

/**
 * The extension `typed` is for: the one whose keyword starts it, once a space
 * follows. As in Chrome, case does not matter.
 */
export const extensionLineOf = (
  typed: string,
  keywords: readonly ExtensionKeyword[],
): ExtensionLine | undefined => {
  const [, word, text] = /^\s*(\S+)\s+(.*)$/s.exec(typed) ?? [];
  const extension = keywords.find(
    ({ keyword }) => keyword.toLowerCase() === word?.toLowerCase(),
  );
  return extension === undefined || text === undefined
    ? undefined
    : { extension, text };
};

/** `description` with the typed `text` in its place, or `text` without one. */
export const extensionDoes = (description: string, text: string): string =>
  description === "" ? text : description.replaceAll("%s", () => text);

const keywordsSchema = z.array(
  z.object({
    description: z.string(),
    id: z.string(),
    keyword: z.string(),
    name: z.string(),
  }),
);

const suggestionsSchema = z.object({
  description: z.string(),
  suggestions: z.array(
    z.object({ content: z.string(), description: z.string() }),
  ),
});
