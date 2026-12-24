// What the app needs of a scanner, read from the options its driver reports.
// SANE names the common ones (`source`, `mode`, `resolution`, the scan area)
// but each driver words their values its own way.

import type { ScannerOption } from "./scanner-service";
import type { Value } from "./scanner-wire-types";
import type { Settings } from "./settings";

const MM_PER_INCH = 25.4;

/** Where a scanner takes pages from. */
export type Source = {
  source: Settings["source"];
  bothSides: boolean;
  /** The driver's word for it. */
  text: string;
};

/** A rectangle of the glass, in millimeters. */
export type Region = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Size = Pick<Region, "width" | "height">;

/** What to set one option to, by its driver's name. */
export type Step = { name: string; value: Value };

export const optionNamed = (
  options: readonly ScannerOption[],
  name: string,
): ScannerOption | undefined => options.find((option) => option.name === name);

/** The scanner's sources. Empty for one that has only its glass. */
export const sourcesOf = (options: readonly ScannerOption[]): Source[] =>
  textsOf(options, "source").map((text) => ({
    bothSides: /duplex|both|two.?sided/iu.test(text),
    source: sourceNamed(text),
    text,
  }));

/** The details to offer, in dots an inch, least first. */
export const detailsOf = (options: readonly ScannerOption[]): number[] => {
  const limits = optionNamed(options, "resolution")?.limits;
  switch (limits?.type) {
    case "numbers": {
      return limits.values.toSorted((a, b) => a - b);
    }
    case "range": {
      return COMMON_DETAILS.filter(
        (dpi) => dpi >= limits.min && dpi <= limits.max,
      );
    }
    case "any":
    case "texts":
    case undefined: {
      return [];
    }
  }
};

/** The offered detail nearest to `dpi`, or `dpi` when none is offered. */
export const nearestDetail = (
  options: readonly ScannerOption[],
  dpi: number,
): number =>
  detailsOf(options).reduce<number | undefined>(
    (best, detail) =>
      best === undefined || Math.abs(detail - dpi) < Math.abs(best - dpi)
        ? detail
        : best,
    undefined,
  ) ?? dpi;

/**
 * How much the scanner sees from its current source, or `undefined` when it
 * always scans all of it and does not say how much.
 */
export const glassOf = (
  options: readonly ScannerOption[],
): Size | undefined => {
  const width = reach(options, "tl-x", "br-x");
  const height = reach(options, "tl-y", "br-y");
  return width === undefined || height === undefined
    ? undefined
    : { height, width };
};

/** What to set the scanner for. */
export type Wanted = {
  preview: boolean;
  settings: Settings;
};

/**
 * The options to set before a scan, but for its area, in stages: each is
 * worked out from the options as the one before left them, as what a scanner
 * offers depends on its source and mode. Those the scanner has not are for the
 * caller to skip.
 */
export const stagesFor = ({
  preview,
  settings,
}: Wanted): ((options: readonly ScannerOption[]) => Step[])[] => [
  (options) => {
    const source = sourceFor(options, settings);
    return source === undefined ? [] : [text("source", source.text)];
  },
  (options) => {
    const colors = preview && settings.previewInGray ? "gray" : settings.colors;
    const mode = modeFor(options, colors);
    return mode === undefined ? [] : [text("mode", mode)];
  },
  (options) => [
    number("depth", settings.deep && !preview && hasDeep(options) ? 16 : 8),
    number("resolution", detailFor(options, { preview, settings })),
    { name: "preview", value: { on: preview, type: "switch" } },
    ...Object.entries(settings.driver).map(([name, value]) => ({
      name,
      value,
    })),
  ],
];

/** The detail to scan at, in dots an inch. */
export const detailFor = (
  options: readonly ScannerOption[],
  { preview, settings }: Wanted,
): number =>
  nearestDetail(options, preview ? settings.previewDpi : settings.dpi);

/** Whether the app sets the option `name` for each scan. */
export const isSetForScans = (name: string): boolean => SET_FOR_SCANS.has(name);

/**
 * `settings` on this scanner: from the first source it lists when it has none
 * of the kind asked for, as a feeder may be all there is.
 */
export const settingsOn = (
  options: readonly ScannerOption[],
  settings: Settings,
): Settings => {
  const sources = sourcesOf(options).map(({ source }) => source);
  const [first = settings.source] = sources;
  return sources.includes(settings.source)
    ? settings
    : { ...settings, source: first };
};

/**
 * The options to set last, to scan `region`, or all of the glass. The far
 * corner is set between two settings of the near one: a driver may refuse a
 * corner past the other.
 */
export const areaSteps = (
  options: readonly ScannerOption[],
  dpi: number,
  region: Region | undefined,
): Step[] => {
  const glass = glassOf(options);
  if (glass === undefined) {
    return [];
  } else {
    const { height, width, x, y } = region ?? { ...glass, x: 0, y: 0 };
    const at = (name: string, length: number) => {
      const option = optionNamed(options, name);
      const units = option?.unit === "pixels" ? dpi / MM_PER_INCH : 1;
      const [least, most] = rangeOf(option) ?? [0, 0];
      return number(name, Math.min(most, least + length * units));
    };
    return [
      at("tl-x", 0),
      at("tl-y", 0),
      // A feeder that asks for the paper's size centers the area by it.
      ...(optionNamed(options, "page-width") === undefined
        ? []
        : [number("page-width", x + width)]),
      ...(optionNamed(options, "page-height") === undefined
        ? []
        : [number("page-height", y + height)]),
      at("br-x", x + width),
      at("br-y", y + height),
      at("tl-x", x),
      at("tl-y", y),
    ];
  }
};

/** The scanner's source for `settings`: its both-sides one if asked. */
export const sourceFor = (
  options: readonly ScannerOption[],
  settings: Pick<Settings, "source" | "bothSides">,
): Source | undefined => {
  const sources = sourcesOf(options).filter(
    ({ source }) => source === settings.source,
  );
  return (
    sources.find(({ bothSides }) => bothSides === settings.bothSides) ??
    sources[0]
  );
};

/**
 * Whether the user turns the stack over for both sides, as the feeder scans
 * only one.
 */
export const flipsStack = (
  options: readonly ScannerOption[],
  settings: Pick<Settings, "source" | "bothSides">,
): boolean =>
  settings.source === "feeder" &&
  settings.bothSides &&
  sourceFor(options, settings)?.bothSides === false;

/**
 * The scanner's own buttons that ask for a scan. Drivers report each as an
 * option only the scanner sets.
 */
export const buttonsOf = (options: readonly ScannerOption[]): ScannerOption[] =>
  options.filter(({ name, settable }) => !settable && SCAN_BUTTON.test(name));

/** Whether a scan button is held down. */
export const isPressed = (options: readonly ScannerOption[]): boolean =>
  buttonsOf(options).some(({ value }) => {
    switch (value?.type) {
      case "switch": {
        return value.on;
      }
      case "numbers": {
        return value.values.some((number_) => number_ !== 0);
      }
      case "text":
      case undefined: {
        return false;
      }
    }
  });

/** Whether `option` already holds `value`. */
export const holds = (option: ScannerOption, value: Value): boolean => {
  const { value: held } = option;
  if (held === undefined) {
    return false;
  } else {
    switch (value.type) {
      case "switch": {
        return held.type === "switch" && held.on === value.on;
      }
      case "text": {
        return held.type === "text" && held.text === value.text;
      }
      case "numbers": {
        return (
          held.type === "numbers" &&
          held.values.length === value.values.length &&
          held.values.every(
            (number_, index) =>
              Math.abs(number_ - (value.values[index] ?? Number.NaN)) < 0.001,
          )
        );
      }
    }
  }
};

/** Whether the scanner can send 16 bits a color. */
export const hasDeep = (options: readonly ScannerOption[]): boolean => {
  const limits = optionNamed(options, "depth")?.limits;
  switch (limits?.type) {
    case "numbers": {
      return limits.values.includes(16);
    }
    case "range": {
      return limits.max >= 16;
    }
    case "any":
    case "texts":
    case undefined: {
      return false;
    }
  }
};

/** The part of the glass the scanner is set to scan, in millimeters. */
export const regionOf = (
  options: readonly ScannerOption[],
): Region | undefined => {
  const at = (name: string) => {
    const option = optionNamed(options, name);
    const value = option?.value;
    const position = value?.type === "numbers" ? value.values[0] : undefined;
    return position === undefined || option === undefined
      ? undefined
      : inMillimeters(options, option, position);
  };
  const [x, y, right, bottom] = [
    at("tl-x"),
    at("tl-y"),
    at("br-x"),
    at("br-y"),
  ];
  const [left, top] = [
    rangeOf(optionNamed(options, "tl-x"))?.[0],
    rangeOf(optionNamed(options, "tl-y"))?.[0],
  ];
  return x === undefined ||
    y === undefined ||
    right === undefined ||
    bottom === undefined ||
    left === undefined ||
    top === undefined
    ? undefined
    : { height: bottom - y, width: right - x, x: x - left, y: y - top };
};

const sourceNamed = (text: string): Settings["source"] => {
  if (/transp|film|slide|negative|\btpu|\btma/iu.test(text)) {
    return "film";
  } else if (/adf|feeder|duplex/iu.test(text)) {
    return "feeder";
  } else {
    return "glass";
  }
};

/** Drivers' names for them: a word for what each is for, or a number. */
const SCAN_BUTTON = /^(?:scan|start|copy|email|file|pdf|button[ -]?\d+)$/u;

const SET_FOR_SCANS: ReadonlySet<string> = new Set([
  "br-x",
  "br-y",
  "depth",
  "mode",
  "page-height",
  "page-width",
  "preview",
  "resolution",
  "source",
  "tl-x",
  "tl-y",
]);

const COMMON_DETAILS = [
  50, 75, 100, 150, 200, 300, 400, 600, 1200, 2400, 3200, 4800, 6400, 9600,
];

/**
 * The driver's word for a color mode. Black and white is made from gray, so
 * where black starts can be moved after the scan.
 */
const modeFor = (
  options: readonly ScannerOption[],
  colors: Settings["colors"],
): string | undefined => {
  const modes = textsOf(options, "mode");
  const first = (...words: RegExp[]) =>
    words
      .map((word) => modes.find((mode) => word.test(mode)))
      .find((mode) => mode !== undefined);
  const color = /colou?r/iu;
  const gray = /gr[ae]y/iu;
  const lineart = /lineart|line art|binary|black|mono/iu;
  return colors === "color"
    ? first(color, gray, lineart)
    : first(gray, color, lineart);
};

/** How far apart, in millimeters, the options for two edges can be. */
const reach = (
  options: readonly ScannerOption[],
  near: string,
  far: string,
): number | undefined => {
  const start = rangeOf(optionNamed(options, near));
  const option = optionNamed(options, far);
  const end = rangeOf(option);
  if (start === undefined || end === undefined || option === undefined) {
    return undefined;
  } else {
    return inMillimeters(options, option, end[1] - start[0]);
  }
};

const inMillimeters = (
  options: readonly ScannerOption[],
  option: ScannerOption,
  length: number,
): number =>
  option.unit === "pixels" ? (length / dpiOf(options)) * MM_PER_INCH : length;

/** The detail the scanner is set to now, which its pixels are counted at. */
const dpiOf = (options: readonly ScannerOption[]): number => {
  const value = optionNamed(options, "resolution")?.value;
  const dpi = value?.type === "numbers" ? value.values[0] : undefined;
  return dpi ?? 300;
};

const rangeOf = (
  option: ScannerOption | undefined,
): [number, number] | undefined => {
  switch (option?.limits.type) {
    case "range": {
      return [option.limits.min, option.limits.max];
    }
    case "numbers": {
      return [
        Math.min(...option.limits.values),
        Math.max(...option.limits.values),
      ];
    }
    case "any":
    case "texts":
    case undefined: {
      return undefined;
    }
  }
};

const textsOf = (options: readonly ScannerOption[], name: string): string[] => {
  const limits = optionNamed(options, name)?.limits;
  return limits?.type === "texts" ? limits.values : [];
};

const text = (name: string, value: string): Step => ({
  name,
  value: { text: value, type: "text" },
});

const number = (name: string, value: number): Step => ({
  name,
  value: { type: "numbers", values: [value] },
});
