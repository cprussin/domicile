import { describe, expect, it } from "bun:test";

import type { Region, Wanted } from "./driver";
import {
  areaSteps,
  detailsOf,
  flipsStack,
  glassOf,
  hasDeep,
  holds,
  isPressed,
  nearestDetail,
  regionOf,
  settingsOn,
  sourceFor,
  sourcesOf,
  stagesFor,
} from "./driver";
import { scannerOption, testScanner } from "./fake-scanner";
import type { ScannerOption } from "./scanner-service";
import type { Value } from "./scanner-wire-types";
import { DOCUMENT } from "./settings";

const TESTER = testScanner();

const option = (
  name: string,
  limits: ScannerOption["limits"],
  more: Partial<ScannerOption> = {},
): ScannerOption => scannerOption(name, { limits, ...more });

const texts = (name: string, ...values: string[]) =>
  option(name, { type: "texts", values });

const lengths = (
  name: string,
  min: number,
  max: number,
  unit = "millimeters",
) =>
  option(
    name,
    { max, min, step: 0, type: "range" },
    { kind: "decimal", unit: unit as ScannerOption["unit"] },
  );

const stepValue = (
  options: ScannerOption[],
  wanted: Partial<Wanted>,
  name: string,
): Value | undefined =>
  stagesFor({ preview: false, settings: DOCUMENT, ...wanted })
    .flatMap((stage) => stage(options))
    .findLast((step) => step.name === name)?.value;

describe(sourcesOf, () => {
  it.each([
    ["Flatbed", "glass", false],
    ["Automatic Document Feeder", "feeder", false],
    ["ADF", "feeder", false],
    ["ADF Duplex", "feeder", true],
    ["ADF - Both sides", "feeder", true],
    ["Transparency Unit", "film", false],
    ["TPU8x10", "film", false],
    ["Negative Film", "film", false],
    ["Document Table", "glass", false],
  ] as const)("takes %s for the %s", (text, source, bothSides) => {
    expect(sourcesOf([texts("source", text)])).toEqual([
      { bothSides, source, text },
    ]);
  });

  it("finds none on a scanner with only its glass", () => {
    expect(sourcesOf([])).toEqual([]);
  });
});

describe(sourceFor, () => {
  const options = [texts("source", "Flatbed", "ADF Front", "ADF Duplex")];

  it("takes the feeder that scans both sides when asked", () => {
    const text = (bothSides: boolean) =>
      sourceFor(options, { bothSides, source: "feeder" })?.text;
    expect(text(true)).toBe("ADF Duplex");
    expect(text(false)).toBe("ADF Front");
  });

  it("takes the feeder there is", () => {
    expect(sourceFor(TESTER, { bothSides: true, source: "feeder" })?.text).toBe(
      "Automatic Document Feeder",
    );
  });
});

describe(settingsOn, () => {
  const sourceOn = (source: "glass" | "film", ...sources: string[]) =>
    settingsOn([texts("source", ...sources)], { ...DOCUMENT, source }).source;

  it("scans from where the scanner takes pages", () => {
    expect(sourceOn("glass", "ADF Front", "ADF Duplex")).toBe("feeder");
    expect(sourceOn("film", "Flatbed", "ADF")).toBe("glass");
  });

  it("leaves a source the scanner has, or can't tell, as it is", () => {
    expect(sourceOn("glass", "ADF", "Flatbed")).toBe("glass");
    expect(settingsOn([], DOCUMENT)).toEqual(DOCUMENT);
  });
});

describe(flipsStack, () => {
  it("is for a feeder that scans only one side", () => {
    const wanted = { bothSides: true, source: "feeder" } as const;
    expect(flipsStack(TESTER, wanted)).toBe(true);
    expect(flipsStack(TESTER, { ...wanted, bothSides: false })).toBe(false);
    expect(flipsStack([texts("source", "ADF", "ADF Duplex")], wanted)).toBe(
      false,
    );
  });
});

describe(isPressed, () => {
  const button = (name: string, more: Partial<ScannerOption>) =>
    isPressed([
      scannerOption(name, {
        settable: false,
        value: { type: "numbers", values: [1] },
        ...more,
      }),
    ]);

  it("reads the scan buttons only", () => {
    expect(button("button-1", {})).toBe(true);
    expect(
      button("button-1", { value: { type: "numbers", values: [0] } }),
    ).toBe(false);
    expect(button("scan", { value: { on: true, type: "switch" } })).toBe(true);
    expect(button("scan", { settable: true })).toBe(false);
    expect(button("page-loaded", {})).toBe(false);
  });
});

describe(detailsOf, () => {
  it("offers common details within a range", () => {
    expect(detailsOf(TESTER)).toEqual([
      50, 75, 100, 150, 200, 300, 400, 600, 1200,
    ]);
  });

  it("offers the driver's own list, least first", () => {
    const options = [
      option("resolution", { type: "numbers", values: [600, 75, 300] }),
    ];
    expect(detailsOf(options)).toEqual([75, 300, 600]);
    expect(nearestDetail(options, 4800)).toBe(600);
    expect(nearestDetail(options, 250)).toBe(300);
  });

  it("asks for any detail of a scanner that offers none", () => {
    expect(nearestDetail([], 250)).toBe(250);
  });
});

describe(glassOf, () => {
  it("measures the glass", () => {
    expect(glassOf(TESTER)).toEqual({ height: 200, width: 200 });
  });

  it("measures glass counted in pixels", () => {
    const options = [
      option(
        "resolution",
        { type: "any" },
        { value: { type: "numbers", values: [100] } },
      ),
      ...["tl-x", "tl-y", "br-x", "br-y"].map((name) =>
        lengths(name, 0, 1000, "pixels"),
      ),
    ];
    expect(glassOf(options)).toEqual({ height: 254, width: 254 });
  });

  it("does not guess a size the scanner does not give", () => {
    expect(glassOf([])).toBeUndefined();
  });
});

describe(regionOf, () => {
  it("reads the area the scanner is set to", () => {
    expect(regionOf(TESTER)).toEqual({ height: 100, width: 80, x: 0, y: 0 });
  });
});

describe(hasDeep, () => {
  it("reads whether 16 bits are offered", () => {
    expect(hasDeep(TESTER)).toBe(true);
    expect(hasDeep([])).toBe(false);
  });
});

describe(stagesFor, () => {
  it("sets the source, then the mode, before what depends on them", () => {
    expect(
      stagesFor({ preview: false, settings: DOCUMENT }).map((stage) =>
        stage(TESTER).map(({ name }) => name),
      ),
    ).toEqual([["source"], ["mode"], ["depth", "resolution", "preview"]]);
  });

  it("scans gray for black and white, whose edge can then be moved", () => {
    const options = [texts("mode", "Lineart", "Gray", "Color")];
    expect(
      stepValue(
        options,
        { settings: { ...DOCUMENT, colors: "black_and_white" } },
        "mode",
      ),
    ).toEqual({ text: "Gray", type: "text" });
    expect(stepValue(options, {}, "mode")).toEqual({
      text: "Color",
      type: "text",
    });
  });

  it("previews in gray when asked", () => {
    expect(
      stepValue(
        TESTER,
        { preview: true, settings: { ...DOCUMENT, previewInGray: true } },
        "mode",
      ),
    ).toEqual({ text: "Gray", type: "text" });
  });

  it("puts the user's own driver settings over the app's", () => {
    const value = { type: "numbers" as const, values: [1] };
    expect(
      stepValue(
        TESTER,
        { settings: { ...DOCUMENT, driver: { depth: value } } },
        "depth",
      ),
    ).toEqual(value);
  });

  it("asks for 16 bits only where there are", () => {
    const deep = { settings: { ...DOCUMENT, deep: true } };
    expect(stepValue(TESTER, deep, "depth")).toEqual({
      type: "numbers",
      values: [16],
    });
    expect(stepValue([], deep, "depth")).toEqual({
      type: "numbers",
      values: [8],
    });
  });
});

describe(areaSteps, () => {
  const near = ["tl-x", "tl-y"];

  it("sets the far corner between two settings of the near one", () => {
    expect(
      areaSteps(TESTER, 300, { height: 50, width: 40, x: 10, y: 20 }).map(
        ({ name }) => name,
      ),
    ).toEqual([...near, "br-x", "br-y", ...near]);
  });

  it("measures the area as the driver does", () => {
    const options = [
      lengths("tl-x", 5, 105, "pixels"),
      lengths("tl-y", 0, 100),
      lengths("br-x", 5, 105, "pixels"),
      lengths("br-y", 0, 100),
    ];
    const region: Region = { height: 500, width: 20, x: 10, y: 0 };
    const value = (name: string) =>
      areaSteps(options, 25.4, region).findLast((step) => step.name === name)
        ?.value;
    expect(value("tl-x")).toEqual({ type: "numbers", values: [15] });
    expect(value("br-x")).toEqual({ type: "numbers", values: [35] });
    expect(value("br-y")).toEqual({ type: "numbers", values: [100] });
  });
});

describe(holds, () => {
  it("compares a fixed-point value closely, not exactly", () => {
    const held = option(
      "br-x",
      { type: "any" },
      { value: { type: "numbers", values: [215.899_99] } },
    );
    expect(holds(held, { type: "numbers", values: [215.9] })).toBe(true);
    expect(holds(held, { type: "numbers", values: [215] })).toBe(false);
    expect(holds(held, { text: "215", type: "text" })).toBe(false);
  });
});
