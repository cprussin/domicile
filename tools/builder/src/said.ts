// Reads what a confined step prints. The step runs the shell's own code, so
// nothing it prints is passed on as a step of the builder's.

import { z } from "zod";

/** What a line of a confined step's output says. */
export enum SaidKind {
  Failed,
  Log,
  Serving,
}

export const Said = {
  /** The step failed, with the reason. */
  Failed: (why: string) => ({ kind: SaidKind.Failed as const, why }),
  /** Anything else, as a line `domicile` reads as the build log. */
  Log: (line: string) => ({ kind: SaidKind.Log as const, line }),
  /** The dev server listens. */
  Serving: () => ({ kind: SaidKind.Serving as const }),
};

export type Said = ReturnType<(typeof Said)[keyof typeof Said]>;

const failed = z.object({ step: z.literal("failed"), why: z.string() });
const serving = z.object({ step: z.literal("serving") });

/** What a terminal acts on instead of showing, but for tabs, lines and colors. */
const CONTROL =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: what it removes
  /\u001b(?!\[[\d;]*m)|[\u0000-\u0008\u000b-\u001a\u001c-\u001f\u007f-\u009f]/g;

/** `text` with nothing a terminal would act on but colors. */
export const shown = (text: string): string => text.replaceAll(CONTROL, "");

/** What `line` says. */
export const said = (line: string): Said => {
  const parsed = parsedJson(line);
  const failure = failed.safeParse(parsed);
  if (failure.success) {
    return Said.Failed(shown(failure.data.why));
  } else if (serving.safeParse(parsed).success) {
    return Said.Serving();
  } else {
    // `domicile` reads a step from JSON alone, which starts with a bracket.
    const text = shown(line);
    return Said.Log(/^\s*[[{]/.test(text) ? `| ${text}` : text);
  }
};

/** `line` as JSON, or `undefined` for a line that isn't any. */
const parsedJson = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    } else {
      throw error;
    }
  }
};
