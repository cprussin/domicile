// The programs dictation runs: `domicile-speech`, which hears the microphone,
// and `domicile-speech-model`, which downloads what it needs. See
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
  z.object({ kind: z.literal("transcribing") }),
  z.object({ kind: z.literal("text"), text: z.string() }),
]);

/** A line of `domicile-speech`. */
export type Speech = z.infer<typeof speechSchema>;

const progressSchema = z.object({ bytes: z.number(), held: z.number() });

/** How much of the model is here. */
export type Progress = z.infer<typeof progressSchema>;

/** Records the microphone, from now until `stop` or `cancel`. */
export type SpeechRecording = {
  /** Turns the microphone off, and has what it heard written. */
  stop: () => void;
  /** Turns the microphone off and forgets what it heard. */
  cancel: () => void;
  /** Settles once it is over; rejects with why when it failed. */
  ended: Promise<void>;
};

/** Downloads the model, until it is here or `stop`. */
export type ModelDownload = {
  stop: () => void;
  /** Settles once the model is here; rejects with why when it failed. */
  ended: Promise<void>;
};

type ProcessesDesktop = { processes: Pick<Domicile["processes"], "spawn"> };

export const recordSpeech = (
  domicile: ProcessesDesktop,
  onSpeech: (speech: Speech) => void,
): SpeechRecording => {
  const program = startProgram(
    "domicile-speech",
    domicile.processes.spawn(["domicile-speech"], { stdin: true }),
    (line) => {
      onSpeech(speechSchema.parse(JSON.parse(line)));
    },
  );
  return {
    cancel: () => {
      program.use((process) => {
        process.closeStdin();
      });
    },
    ended: program.ended,
    stop: () => {
      program.use((process) => {
        process.write("stop\n");
      });
    },
  };
};

export const downloadModel = (
  domicile: ProcessesDesktop,
  onProgress: (progress: Progress) => void,
): ModelDownload => {
  const program = startProgram(
    "domicile-speech-model",
    domicile.processes.spawn(["domicile-speech-model"], { stdin: true }),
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
