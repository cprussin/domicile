import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import { SoundSource } from "@domicile-desktop/sdk/sound-source";
import {
  lockScreenReadouts,
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { INFO, UNNAMED_LIST } from "./pactl.fixture";
import { soundServer } from "./sound-server";
import { readServer } from "./watch-audio";

const SPEAKERS = "output:alsa_output.pci";
const MICROPHONE = "input:alsa_input.pci";
const PLAYING = "playback:4";
const RECORDING = "recording:7";

describe("a mixer", () => {
  it("sends only the recorded calls", async () => {
    const { host, sent } = recordingHost();
    const domicile = appDesktop(host);
    const sound = soundServer(domicile, undefined, () => undefined);

    // Recorded as sent, answered as a server with a name `pactl` can't write
    // as JSON answers.
    await readServer({
      ...domicile,
      processes: {
        ...domicile.processes,
        run: (argv, options) => {
          domicile.processes.run(argv, options).catch(() => undefined);
          return Promise.resolve(
            Ok({
              code: 0,
              signal: undefined,
              stderr: "",
              stdout: argv.at(-1) === "info" ? INFO : UNNAMED_LIST,
            }),
          );
        },
      },
    });
    await sound.setVolume(MICROPHONE, 0.5);
    // Unmuting a microphone first reads what it passes through.
    await sound.setMuted(MICROPHONE, false);
    await sound.setVolume(PLAYING, 1);
    await sound.setMuted(PLAYING, true);
    await sound.setVolume(RECORDING, 1);
    await sound.setMuted(RECORDING, true);
    await sound.setDefault(SPEAKERS);
    await sound.setDefault(MICROPHONE);
    await sound.moveStream(PLAYING, SPEAKERS);
    await sound.moveStream(RECORDING, MICROPHONE);
    await sound.setPort(SPEAKERS, "analog-output-headphones");
    await sound.setPort(MICROPHONE, "analog-input-mic");
    await sound.setProfile("alsa_card.pci", "output:analog-stereo");
    const meters = sound.meters(() => undefined);
    meters.meter(
      new Map<string, SoundSource>([
        [MICROPHONE, SoundSource.Device("alsa_input.pci")],
        [PLAYING, SoundSource.Stream(4)],
      ]),
    );
    meters.stop();

    const always = lockScreenReadouts("system-audio");
    expect(
      sent.filter((call) => !always.some((one) => Bun.deepEquals(one, call))),
    ).toEqual(unlockedCalls("system-audio"));
  });
});
