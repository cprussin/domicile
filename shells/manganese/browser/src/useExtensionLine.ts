import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useState } from "react";
import type {
  ExtensionKeyword,
  ExtensionLine,
  ExtensionSuggestions,
  ExtensionTyping,
} from "./extension-keywords";
import { extensionLineOf } from "./extension-keywords";

const log = logger("extension-keywords");

const NONE: readonly ExtensionKeyword[] = [];

/**
 * The extension that takes the `typed` line and what it offers for it, or
 * nothing when the line starts with no extension's keyword. Tells the
 * extension of each change, and once the line is no longer its.
 *
 * `typing` is asked for the keywords each time the user starts to edit. Memoize
 * it. `typed` is `undefined` while nobody edits the line.
 */
export const useExtensionLine = (
  typing: ExtensionTyping | undefined,
  typed: string | undefined,
): (ExtensionLine & ExtensionSuggestions) | undefined => {
  const [listed, setListed] = useState({ keywords: NONE, typing });
  const [answer, setAnswer] = useState<
    { from: string; suggested: ExtensionSuggestions } | undefined
  >();

  const editing = typed !== undefined;
  useEffect(() => {
    let current = true;
    if (editing) {
      typing?.list().then(
        (keywords) => {
          if (current) {
            setListed({ keywords, typing });
          }
        },
        (error: unknown) => {
          log.error("Couldn't list the extensions' keywords", error);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [editing, typing]);

  // Another page's keywords are never used, even until this one's answer.
  const line = extensionLineOf(
    typed ?? "",
    listed.typing === typing ? listed.keywords : NONE,
  );
  const id = line?.extension.id;
  const text = line?.text;

  useEffect(
    () =>
      id === undefined
        ? undefined
        : () => {
            typing?.stop();
            setAnswer(undefined);
          },
    [id, typing],
  );

  useEffect(() => {
    let current = true;
    if (id !== undefined && text !== undefined) {
      typing?.suggest(id, text).then(
        (suggested) => {
          if (current) {
            setAnswer({ from: id, suggested });
          }
        },
        (error: unknown) => {
          log.error(`Extension ${id} gave no suggestions`, error);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [id, text, typing]);

  // The last answer stays until the next, so the list does not blink with each
  // letter.
  return line === undefined
    ? undefined
    : {
        ...line,
        ...(answer !== undefined && answer.from === id
          ? answer.suggested
          : { description: line.extension.description, suggestions: [] }),
      };
};
