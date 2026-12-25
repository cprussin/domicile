import { describe, expect, it } from "bun:test";
import { None, Ok, Some } from "@cprussin/option-result";
import { Connectivity, Link } from "@domicile-desktop/system-network/network";

import { batteryReadout, networkReadout, soundReadout } from "./readouts";

const speaker = (fields: object) => ({
  default: true,
  description: "Speakers",
  filtered: false,
  id: "s",
  monitor: false,
  muted: false,
  port: undefined,
  ports: [],
  through: [],
  volume: 0.424,
  ...fields,
});

const audio = (...outputs: ReturnType<typeof speaker>[]) => ({
  cards: [],
  inputs: [],
  meters: new Map(),
  outputs,
  playback: [],
  recording: [],
});

describe("readouts", () => {
  it("rounds the battery, and has none on a desktop computer", () => {
    expect(batteryReadout(Some({ charge: 0.826, charging: true }))).toEqual({
      charging: true,
      percent: 83,
    });
    expect(batteryReadout(None())).toBeUndefined();
    expect(batteryReadout(undefined)).toBeUndefined();
  });

  it("names the network it is on", () => {
    const on = (link: Link) =>
      networkReadout(Ok({ connectivity: Connectivity.Full, link }));
    expect(on(Link.Wifi("Attic", 0.7))).toEqual({
      name: "Attic",
      percent: 70,
    });
    expect(on(Link.Wired("Office"))).toEqual({
      name: "Wired",
      percent: undefined,
    });
    expect(on(Link.None())).toEqual({ name: "Offline", percent: undefined });
    expect(networkReadout(undefined)).toBeUndefined();
  });

  it("reads the default output's volume", () => {
    expect(
      soundReadout(audio(speaker({ default: false, volume: 1 }), speaker({}))),
    ).toEqual({ id: "s", muted: false, percent: 42 });
    expect(soundReadout(audio())).toBeUndefined();
  });
});
