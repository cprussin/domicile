import { describe, expect, it } from "bun:test";
import { SoundSource } from "@domicile-desktop/sdk/sound-source";
import type { Audio, AudioDevice } from "@domicile-desktop/system-audio/audio";

import { recordingMicrophones } from "./recording-microphones";

const input = (id: string, more: Partial<AudioDevice> = {}): AudioDevice => ({
  default: false,
  description: id,
  filtered: false,
  id,
  monitor: false,
  muted: false,
  port: undefined,
  ports: [],
  through: [],
  volume: 1,
  ...more,
});

const audio = (inputs: readonly AudioDevice[]): Audio => ({
  cards: [],
  inputs,
  meters: new Map(
    inputs.map((device) => [
      device.id,
      SoundSource.Device(`node-${device.id}`),
    ]),
  ),
  outputs: [],
  playback: [],
  recording: [],
});

describe("recordingMicrophones", () => {
  it("is none before the sound server says", () => {
    expect(recordingMicrophones(undefined)).toEqual([]);
  });

  it("lists each microphone by its node, leaving out monitors and filtered ones", () => {
    const microphones = recordingMicrophones(
      audio([
        input("input:a", { default: true, description: "AirPods Pro" }),
        input("input:monitor", { monitor: true }),
        input("input:raw", { filtered: true }),
      ]),
    );

    expect(microphones).toEqual([
      { default: true, description: "AirPods Pro", node: "node-input:a" },
    ]);
  });
});
