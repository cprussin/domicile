// The speech recognizer a user names under `shell_options.dictation`: three
// commands run through `domicile.processes`, as Voxtype's `record start`,
// `record stop` and `record cancel` are. Manganese ships no recognizer.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";

import type { DictationDestination, DictationRecognizer } from "./dictation";
import { insertTextArgv } from "./dictation";

/** The recognizer's commands, each as the option's text holds it. */
export type RecognizerCommands = {
  start: string;
  stop: string;
  cancel: string;
};

/** A command's words: its text split on whitespace, run with no shell. */
export const commandArgv = (command: string): readonly string[] =>
  command.split(/\s+/).filter((word) => word !== "");

/**
 * The recognizer that runs `commands` with `run`. What `stop` prints is what
 * was said. A command that names nothing, cannot start or exits other than 0
 * gives why.
 */
export const commandRecognizer = (
  run: Processes["run"],
  commands: RecognizerCommands,
): DictationRecognizer<string> => ({
  cancel: async () =>
    (await ran(run, commands.cancel)).map(() => "canceled" as const),
  start: async () =>
    (await ran(run, commands.start)).map(() => "started" as const),
  stop: () => ran(run, commands.stop),
});

/**
 * Types into a browser window by running {@link insertTextArgv}'s command,
 * `domicile devtools`.
 */
export const commandInsert =
  (run: Processes["run"]) =>
  async (
    destination: DictationDestination,
    text: string,
  ): Promise<Result<"inserted", string>> =>
    (
      await ranArgv(
        run,
        insertTextArgv(destination, text),
        // Not the argv, which holds what was said.
        "domicile devtools Input.insertText",
      )
    ).map(() => "inserted" as const);

/** Runs `command`, giving what it printed or why it failed. */
const ran = (
  run: Processes["run"],
  command: string,
): Promise<Result<string, string>> => {
  const argv = commandArgv(command);
  return argv.length === 0
    ? Promise.resolve(Err("manganese: dictation's recognizer names no command"))
    : ranArgv(run, argv, command);
};

/** Runs `argv`, named `label` in an error, giving what it printed. */
const ranArgv = async (
  run: Processes["run"],
  argv: readonly string[],
  label: string,
): Promise<Result<string, string>> =>
  (await run(argv)).match<Result<string, string>>({
    Err: (error) => Err(`manganese: could not run \`${label}\`: ${error.message}`),
    Ok: ({ code, stderr, stdout }) =>
      code === 0
        ? Ok(stdout)
        : Err(
            `manganese: \`${label}\` exited with ${String(code)}: ${stderr.trim()}`,
          ),
  });
