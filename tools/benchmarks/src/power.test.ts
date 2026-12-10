import { describe, expect, test } from "bun:test";

import {
  cpuTicks,
  drmClients,
  hwmonInputs,
  interval,
  powerSupply,
  sensors,
  summarize,
  summarizeSensors,
} from "./power";

/** The largest value Intel's package energy counter reaches before it wraps. */
const MAX_ENERGY_UJ = 262_143_328_850;

/** An i915 DRM file's fdinfo, as the kernel writes it. */
const fdinfo = (clientId: number, renderNs: number) =>
  [
    "pos:\t0",
    "flags:\t02100002",
    "mnt_id:\t26",
    "ino:\t1044",
    "drm-driver:\ti915",
    `drm-client-id:\t${String(clientId)}`,
    "drm-pdev:\t0000:00:02.0",
    `drm-engine-render:\t${String(renderNs)} ns`,
    "drm-engine-copy:\t0 ns",
    "drm-engine-video:\t0 ns",
    "drm-engine-capacity-video:\t2",
    "drm-engine-video-enhance:\t0 ns",
    "",
  ].join("\n");

const descriptor = (program: string, clientId: number, renderNs: number) => ({
  fdinfo: fdinfo(clientId, renderNs),
  path: `/proc/1/fdinfo/${String(clientId)}`,
  program,
});

/** A reading of `descriptors` and one package zone, with CPU idle. */
const reading = ({
  atMs,
  busyTicks = 0,
  descriptors = [],
  energyUj = 0,
  totalTicks = atMs,
}: {
  atMs: number;
  busyTicks?: number;
  descriptors?: ReturnType<typeof descriptor>[];
  energyUj?: number;
  totalTicks?: number;
}) => ({
  atMs,
  busyTicks,
  clients: drmClients(descriptors),
  totalTicks,
  zones: [{ energyUj, maxEnergyUj: MAX_ENERGY_UJ, name: "package-0" }],
});

describe("drmClients", () => {
  test("reads an i915 client's id and each engine's time", () => {
    const [client] = drmClients([descriptor("kitty", 52, 9_288_864_723)]);
    expect(client?.id).toBe("0000:00:02.0/52");
    expect(client?.driver).toBe("i915");
    // `drm-engine-capacity-video` counts engines, not time.
    expect(client?.engineNs).toEqual({
      copy: 0,
      render: 9_288_864_723,
      video: 0,
      "video-enhance": 0,
    });
  });

  test("counts a DRM file once, named for each program that holds it", () => {
    const clients = drmClients([
      descriptor("/usr/lib/systemd/systemd-logind", 52, 1000),
      descriptor("/opt/domicile/engine/chrome", 52, 1000),
      descriptor("/opt/domicile/engine/chrome", 52, 1000),
    ]);
    expect(clients.map(({ program }) => program)).toEqual([
      "/usr/lib/systemd/systemd-logind + /opt/domicile/engine/chrome",
    ]);
  });

  test("leaves out a descriptor that is not a DRM file", () => {
    expect(
      drmClients([
        {
          fdinfo: "pos:\t0\nflags:\t02\nmnt_id:\t15\nino:\t7\n",
          path: "/proc/1/fdinfo/0",
          program: "kitty",
        },
      ]),
    ).toEqual([]);
  });
});

describe("cpuTicks", () => {
  test("counts busy as every tick but idle and iowait", () => {
    expect(
      cpuTicks(
        "cpu  100 0 50 800 50 0 0 0 0 0\ncpu0 100 0 50 800 50 0 0 0 0 0\n",
      ),
    ).toEqual({ busyTicks: 150, totalTicks: 1000 });
  });

  test("throws on text with no cpu line", () => {
    expect(() => cpuTicks("intr 1 2 3\n")).toThrow();
  });
});

describe("interval", () => {
  test("takes render busy per program and package power over the interval", () => {
    const result = interval(
      reading({ atMs: 0, descriptors: [descriptor("kitty", 52, 0)] }),
      reading({
        atMs: 1000,
        descriptors: [descriptor("kitty", 52, 250_000_000)],
        energyUj: 6_000_000,
      }),
    );
    expect(result.renderPercent).toEqual({ kitty: 25 });
    expect(result.watts).toBe(6);
  });

  test("sums the clients of one program", () => {
    const result = interval(
      reading({
        atMs: 0,
        descriptors: [
          descriptor("domicile", 1, 0),
          descriptor("domicile", 2, 0),
        ],
      }),
      reading({
        atMs: 1000,
        descriptors: [
          descriptor("domicile", 1, 100_000_000),
          descriptor("domicile", 2, 150_000_000),
        ],
      }),
    );
    expect(result.renderPercent).toEqual({ domicile: 25 });
  });

  test("counts energy across a counter that wrapped", () => {
    const result = interval(
      reading({ atMs: 0, energyUj: MAX_ENERGY_UJ - 1_000_000 }),
      reading({ atMs: 1000, energyUj: 2_000_000 }),
    );
    expect(result.watts).toBe(3);
  });

  test("throws when a client went away", () => {
    expect(() =>
      interval(
        reading({ atMs: 0, descriptors: [descriptor("kitty", 52, 0)] }),
        reading({ atMs: 1000 }),
      ),
    ).toThrow("DRM client 0000:00:02.0/52 of kitty went away");
  });

  test("takes CPU as the share of every core's ticks", () => {
    const result = interval(
      reading({ atMs: 0, busyTicks: 0, totalTicks: 0 }),
      reading({ atMs: 1000, busyTicks: 150, totalTicks: 1000 }),
    );
    expect(result.cpuPercent).toBe(15);
  });
});

describe("summarize", () => {
  test("takes the median and range, and a program's over the intervals that name it", () => {
    const each = (watts: number, renderPercent: Record<string, number>) => ({
      cpuPercent: 1,
      renderPercent,
      seconds: 5,
      watts,
    });
    const summary = summarize([
      each(6, { domicile: 10, kitty: 1 }),
      each(4, { domicile: 30 }),
      each(5, { domicile: 20 }),
    ]);
    expect(summary.watts).toEqual({ max: 6, median: 5, min: 4 });
    expect(summary.renderPercent).toEqual({
      domicile: { max: 30, median: 20, min: 10 },
      kitty: { max: 1, median: 1, min: 1 },
    });
  });
});

describe("hwmonInputs", () => {
  test("keys each fan and temperature input by chip and label", () => {
    expect(
      hwmonInputs(
        "coretemp",
        ["name", "temp1_crit", "temp1_input", "temp1_label", "temp2_input"],
        { temp1: "Package id 0" },
      ),
    ).toEqual([
      { file: "temp1_input", key: "coretemp Package id 0", kind: "temp" },
      { file: "temp2_input", key: "coretemp temp2", kind: "temp" },
    ]);
  });

  test("reads fans, and leaves out voltages and power", () => {
    expect(
      hwmonInputs("thinkpad", ["fan1_input", "in0_input", "power1_input"], {}),
    ).toEqual([{ file: "fan1_input", key: "thinkpad fan1", kind: "fan" }]);
  });
});

describe("sensors", () => {
  test("takes fans in RPM and temperatures from millidegrees", () => {
    expect(
      sensors([
        {
          input: { file: "fan1_input", key: "thinkpad fan1", kind: "fan" },
          text: "2900\n",
        },
        {
          input: {
            file: "temp1_input",
            key: "coretemp Package id 0",
            kind: "temp",
          },
          text: "61500\n",
        },
      ]),
    ).toEqual({
      fansRpm: { "thinkpad fan1": 2900 },
      temperaturesC: { "coretemp Package id 0": 61.5 },
    });
  });

  test("leaves out an input whose text is no number", () => {
    expect(
      sensors([
        {
          input: { file: "temp1_input", key: "acpitz temp1", kind: "temp" },
          text: "",
        },
      ]),
    ).toEqual({ fansRpm: {}, temperaturesC: {} });
  });
});

describe("summarizeSensors", () => {
  test("takes each input's median and range over the readings that name it", () => {
    const summary = summarizeSensors([
      { fansRpm: { "thinkpad fan1": 0 }, temperaturesC: { cpu: 50 } },
      { fansRpm: { "thinkpad fan1": 2900 }, temperaturesC: { cpu: 60 } },
      { fansRpm: { "thinkpad fan1": 3100 }, temperaturesC: {} },
    ]);
    expect(summary.fansRpm).toEqual({
      "thinkpad fan1": { max: 3100, median: 2900, min: 0 },
    });
    expect(summary.temperaturesC.cpu?.max).toBe(60);
    expect(summary.temperaturesC.cpu?.min).toBe(50);
  });
});

describe("powerSupply", () => {
  test("reads a battery's status and charge", () => {
    expect(
      powerSupply("BAT0", {
        capacity: "87\n",
        online: undefined,
        status: "Discharging\n",
        type: "Battery\n",
      }),
    ).toEqual({
      capacityPercent: 87,
      name: "BAT0",
      status: "Discharging",
      type: "Battery",
    });
  });

  test("reads whether a mains adapter is plugged in", () => {
    expect(
      powerSupply("AC", {
        capacity: undefined,
        online: "1\n",
        status: undefined,
        type: "Mains\n",
      }),
    ).toEqual({ name: "AC", online: true, type: "Mains" });
  });
});
