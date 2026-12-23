// The programs dictation and the assistant run: `domicile-speech`, which hears
// the microphone, or another program that says the same lines,
// `domicile-voice`, which reads aloud, and `domicile-speech-model`, which
// downloads what `domicile-speech` and `domicile-voice` need. See
// docs/SPEECH.md at the repository's root.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { Subprocess } from "@domicile-desktop/sdk/system";
import { z } from "zod";
import { linesOf } from "./lines";

/** What {@link recordSpeech} hears, as `domicile-speech` says it. */
const speechSchema = z.discriminatedUnion("kind", [
  z.object({ bytes: z.number(), kind: z.literal("not_downloaded") }),
  z.object({ kind: z.literal("listening") }),
  z.object({ kind: z.literal("level"), level: z.number() }),
  z.object({ kind: z.literal("begun") }),
  z.object({ kind: z.literal("partial"), text: z.string() }),
  z.object({ kind: z.literal("transcribing") }),
  z.object({ kind: z.literal("text"), text: z.string() }),
]);

/** A line of `domicile-speech`. */
export type Speech = z.infer<typeof speechSchema>;

/** What {@link readAloud} comes to, as `domicile-voice` says it. */
const readingSchema = z.discriminatedUnion("kind", [
  z.object({ bytes: z.number(), kind: z.literal("not_downloaded") }),
  z.object({ kind: z.literal("speaking") }),
]);

/** A line of `domicile-voice`. */
export type Reading = z.infer<typeof readingSchema>;

const progressSchema = z.object({ bytes: z.number(), held: z.number() });

/** How much of the model is here. */
export type Progress = z.infer<typeof progressSchema>;

/** How {@link recordSpeech} listens. */
export enum Hearing {
  /** Says what it heard once it is stopped. */
  AtTheEnd,
  /** Says what it heard so far, too, as `partial`. */
  Live,
  /**
   * As {@link Hearing.Live}, and waits for the user to speak, however long and
   * over what the speakers play, and stops itself once they pause. Says when
   * they start, as `begun`.
   */
  UntilAPause,
}

/** The program's arguments for each. */
const HEARING = {
  [Hearing.AtTheEnd]: [],
  [Hearing.Live]: ["--live"],
  [Hearing.UntilAPause]: ["--live", "--until-pause"],
};

/** Records the microphone, from now until `stop` or `cancel`. */
export type SpeechRecording = {
  /** Turns the microphone off, and has what it heard written. */
  stop: () => void;
  /** Turns the microphone off and forgets what it heard. */
  cancel: () => void;
  /** Settles once it is over; rejects with why when it failed. */
  ended: Promise<void>;
};

/** Reads a text aloud, until it is said or `stop`. */
export type ReadingAloud = {
  /** Goes quiet at once. */
  stop: () => void;
  /** Settles once it is over; rejects with why when it failed. */
  ended: Promise<void>;
};

/** A model to download. */
export enum Model {
  /** What `domicile-speech` hears with. */
  Speech,
  /** What `domicile-voice` reads with. */
  Voice,
}

/** Downloads the model, until it is here or `stop`. */
export type ModelDownload = {
  stop: () => void;
  /** Settles once the model is here; rejects with why when it failed. */
  ended: Promise<void>;
};

type ProcessesDesktop = { processes: Pick<Domicile["processes"], "spawn"> };

/** Records through the program `argv` starts, or `domicile-speech` if empty. */
export const recordSpeech = (
  domicile: ProcessesDesktop,
  argv: readonly string[],
  onSpeech: (speech: Speech) => void,
  hearing = Hearing.AtTheEnd,
): SpeechRecording => {
  const name = argv[0] ?? "domicile-speech";
  // A run that isn't canceled ends after its last line, `text` or
  // `not_downloaded`. Dictation waits for that line, so a run without it fails.
  const run = { canceled: false, said: false };
  const program = startProgram(
    name,
    domicile.processes.spawn(
      argv.length === 0 ? ["domicile-speech", ...HEARING[hearing]] : argv,
      { stdin: true },
    ),
    (line) => {
      const speech = speechSchema.parse(JSON.parse(line));
      run.said ||= speech.kind === "text" || speech.kind === "not_downloaded";
      onSpeech(speech);
    },
  );
  return {
    cancel: () => {
      run.canceled = true;
      program.use((process) => {
        process.closeStdin();
      });
    },
    ended: program.ended.then(() => {
      if (!run.canceled && !run.said) {
        throw new Error(`${name} ended without saying what it heard`);
      }
    }),
    stop: () => {
      program.use((process) => {
        process.write("stop\n");
      });
    },
  };
};

/** Reads `text` aloud. */
export const readAloud = (
  domicile: ProcessesDesktop,
  text: string,
  onReading: (reading: Reading) => void,
): ReadingAloud => {
  const program = startProgram(
    "domicile-voice",
    domicile.processes.spawn(["domicile-voice"], { stdin: true }),
    (line) => {
      onReading(readingSchema.parse(JSON.parse(line)));
    },
  );
  program.use((process) => {
    const says = text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => `say ${line}\n`);
    process.write(`${says.join("")}end\n`);
  });
  return {
    ended: program.ended,
    stop: () => {
      program.use((process) => {
        process.closeStdin();
      });
    },
  };
};

export const downloadModel = (
  domicile: ProcessesDesktop,
  model: Model,
  onProgress: (progress: Progress) => void,
): ModelDownload => {
  const program = startProgram(
    "domicile-speech-model",
    domicile.processes.spawn(
      ["domicile-speech-model", ...modelArguments(model)],
      { stdin: true },
    ),
    (line) => {
      onProgress(progressSchema.parse(JSON.parse(line)));
    },
  );
  return {
    ended: program.ended,
    stop: () => {
      program.use((process) => {
        process.closeStdin();
      });
    },
  };
};

const modelArguments = (model: Model): string[] => {
  switch (model) {
    case Model.Speech: {
      return [];
    }
    case Model.Voice: {
      return ["voice"];
    }
  }
};

/** A program being started, which can be used before it has. */
type Program = {
  use: (act: (process: Subprocess) => void) => void;
  ended: Promise<void>;
};

const startProgram = (
  name: string,
  starting: ReturnType<ProcessesDesktop["processes"]["spawn"]>,
  onLine: (line: string) => void,
): Program => {
  const started = starting.then((result) =>
    result.match({
      Err: (error) => {
        throw new Error(`${name} did not start: ${error.message}`);
      },
      Ok: (process) => process,
    }),
  );
  return {
    ended: started.then((process) => finish(name, process, onLine)),
    use: (act) => {
      // One that never started fails `ended`, which says so.
      started.then(act, () => undefined);
    },
  };
};

/** Reads `process` to its end, and throws unless it ended well. */
const finish = async (
  name: string,
  process: Subprocess,
  onLine: (line: string) => void,
): Promise<void> => {
  const complaints: string[] = [];
  const [exited] = await Promise.all([
    process.exited,
    linesOf(process.stdout, onLine),
    linesOf(process.stderr, (line) => complaints.push(line)),
  ]);
  exited.match({
    Err: (error) => {
      throw new Error(`${name} broke: ${error.message}`);
    },
    Ok: ({ code }) => {
      if (code !== 0) {
        throw new Error(`${name} failed: ${complaints.join("\n")}`);
      }
    },
  });
};
