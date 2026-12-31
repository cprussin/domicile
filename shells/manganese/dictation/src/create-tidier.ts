// Tidies a dictation while it goes on, a sentence at a time, so little is left
// to do once it ends. The model runs in a program of its own; what to ask it,
// and whether its answer says the same, is decided here.

import { keepsMeaning } from "./keeps-meaning";
import type { Tidied, TidyingProgram } from "./programs";
import { sentencesOf } from "./sentences";
import { withoutFillers } from "./without-fillers";

/** What a tidier runs on. */
export type TidierParts = {
  start: (onTidied: (tidied: Tidied) => void) => TidyingProgram;
  /** Settles once `whole` has waited long enough. */
  patience: () => Promise<void>;
  /** Called when `soFar` would answer another text than before. */
  onChange: () => void;
  /** Says why the program failed. */
  report: (why: unknown) => void;
};

/** Tidies one dictation. */
export type Tidier = {
  /**
   * What was said so far, as it can be shown now: without its "um"s, and with
   * the sentences before the last one tidied as they get done.
   */
  soFar: (said: string) => string;
  /** All that was said, tidied as far as the program can. */
  whole: (said: string) => Promise<string>;
  /** The bytes of the model, if it is not here; 0 if it is or can't run. */
  lacks: Promise<number>;
  end: () => void;
};

/** For words that are not to be tidied. */
export const asSaid: Tidier = {
  end: () => undefined,
  lacks: Promise.resolve(0),
  soFar: (said) => said,
  whole: (said) => Promise.resolve(said),
};

export const createTidier = ({
  onChange,
  patience,
  report,
  start,
}: TidierParts): Tidier => {
  /** Each sentence asked about, and what to write for it. */
  const written = new Map<string, string>();
  const at: {
    asking: string | undefined;
    ended: boolean;
    /** Whether all was said, and `whole` waits for it. */
    isOver: boolean;
    /** Called once there is nothing left to wait for. */
    onDone: (() => void) | undefined;
    /** Whether the program can be asked. */
    runs: boolean;
    /** The sentences to have tidied, the first first. */
    wanted: readonly string[];
  } = {
    asking: undefined,
    ended: false,
    isOver: false,
    onDone: undefined,
    runs: true,
    wanted: [],
  };

  const lacks = Promise.withResolvers<number>();

  /** Asks for the next sentence, or says that all are done. */
  const goOn = () => {
    const next = at.runs
      ? at.wanted.find((sentence) => !written.has(sentence))
      : undefined;
    if (next === undefined) {
      at.onDone?.();
    } else if (at.asking === undefined) {
      at.asking = next;
      program.ask(next);
    }
  };

  const stopAsking = () => {
    at.runs = false;
    goOn();
  };

  const want = (sentences: readonly string[]) => {
    at.wanted = sentences.filter((sentence) => withoutFillers(sentence) !== "");
    goOn();
  };

  const write = (said: string): string =>
    sentencesOf(said)
      .map((sentence) => written.get(sentence) ?? withoutFillers(sentence))
      .filter((sentence) => sentence !== "")
      .join(" ");

  const program = start((tidied) => {
    switch (tidied.kind) {
      case "not_downloaded": {
        lacks.resolve(tidied.bytes);
        stopAsking();
        break;
      }
      case "loading": {
        lacks.resolve(0);
        break;
      }
      case "tidied": {
        const { asking } = at;
        if (asking === undefined) {
          throw new Error("the tidying program answered what nobody asked");
        }
        const plain = withoutFillers(asking);
        written.set(
          asking,
          keepsMeaning(plain, tidied.text) ? tidied.text : plain,
        );
        at.asking = undefined;
        onChange();
        goOn();
        break;
      }
    }
  });
  program.ended.catch((why: unknown) => {
    if (!at.ended) {
      report(why);
      lacks.resolve(0);
      stopAsking();
    }
  });

  return {
    end: () => {
      at.ended = true;
      program.end();
    },
    lacks: lacks.promise,
    soFar: (said) => {
      if (!at.isOver) {
        // The last sentence may go on.
        want(sentencesOf(said).slice(0, -1));
      }
      return write(said);
    },
    whole: async (said) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      at.isOver = true;
      at.onDone = resolve;
      want(sentencesOf(said));
      await Promise.race([promise, patience()]);
      return write(said);
    },
  };
};
