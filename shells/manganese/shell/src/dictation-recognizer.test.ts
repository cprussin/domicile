import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Ran, SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import {
  commandArgv,
  commandInsert,
  commandRecognizer,
} from "./dictation-recognizer";

const VOXTYPE = {
  cancel: "voxtype record cancel",
  start: "voxtype record start",
  stop: "voxtype record stop",
};

/** A `run` that answers every argv with `answer` and keeps what it ran. */
const runner = (answer: Result<Ran, SystemError>) => {
  const ranArgvs: (readonly string[])[] = [];
  return {
    ranArgvs,
    run: (argv: readonly string[]) => {
      ranArgvs.push(argv);
      return Promise.resolve(answer);
    },
  };
};

const exited = (code: number, stdout: string, stderr = ""): Ran => ({
  code,
  signal: undefined,
  stderr,
  stdout,
});

describe("commandArgv", () => {
  it("splits on whitespace and drops empty words", () => {
    expect(commandArgv("  voxtype  record\tstop ")).toEqual([
      "voxtype",
      "record",
      "stop",
    ]);
  });

  it("names nothing for an empty command", () => {
    expect(commandArgv("")).toEqual([]);
  });
});

describe("commandRecognizer", () => {
  it("runs each command's words", async () => {
    const { ranArgvs, run } = runner(Ok(exited(0, "")));
    const recognizer = commandRecognizer(run, VOXTYPE);

    await recognizer.start();
    await recognizer.stop();
    await recognizer.cancel();

    expect(ranArgvs).toEqual([
      ["voxtype", "record", "start"],
      ["voxtype", "record", "stop"],
      ["voxtype", "record", "cancel"],
    ]);
  });

  it("gives what stop printed", async () => {
    const { run } = runner(Ok(exited(0, "hello there\n")));

    expect(await commandRecognizer(run, VOXTYPE).stop()).toEqual(
      Ok("hello there\n"),
    );
  });

  it("marks a start and a cancel that exit 0", async () => {
    const { run } = runner(Ok(exited(0, "")));
    const recognizer = commandRecognizer(run, VOXTYPE);

    expect(await recognizer.start()).toEqual(Ok("started"));
    expect(await recognizer.cancel()).toEqual(Ok("canceled"));
  });

  it("fails a command that exits other than 0, with its stderr", async () => {
    const { run } = runner(Ok(exited(1, "", "no daemon\n")));

    expect(await commandRecognizer(run, VOXTYPE).start()).toEqual(
      Err("manganese: `voxtype record start` exited with 1: no daemon"),
    );
  });

  it("fails a command that cannot start", async () => {
    const { run } = runner(
      Err({ kind: SystemErrorKind.NotFound, message: "not on PATH" }),
    );

    expect(await commandRecognizer(run, VOXTYPE).stop()).toEqual(
      Err("manganese: could not run `voxtype record stop`: not on PATH"),
    );
  });

  it("fails an empty command without running anything", async () => {
    const { ranArgvs, run } = runner(Ok(exited(0, "")));

    expect(
      await commandRecognizer(run, { ...VOXTYPE, start: " " }).start(),
    ).toEqual(Err("manganese: dictation's recognizer names no command"));
    expect(ranArgvs).toEqual([]);
  });
});

describe("commandInsert", () => {
  it("runs domicile devtools on the destination", async () => {
    const { ranArgvs, run } = runner(Ok(exited(0, "")));

    expect(
      await commandInsert(run)({ view: undefined, window: "7" }, "hi"),
    ).toEqual(Ok("inserted"));
    expect(ranArgvs).toEqual([
      [
        "domicile",
        "devtools",
        "--window",
        "7",
        "Input.insertText",
        '{"text":"hi"}',
      ],
    ]);
  });

  it("keeps what was said out of its error", async () => {
    const { run } = runner(Ok(exited(1, "", "private window\n")));

    expect(
      await commandInsert(run)({ view: undefined, window: "7" }, "secret"),
    ).toEqual(
      Err(
        "manganese: `domicile devtools Input.insertText` exited with 1: private window",
      ),
    );
  });
});
