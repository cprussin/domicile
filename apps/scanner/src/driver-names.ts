// Plain names for the options drivers have in common, by their SANE names. An
// option not here still shows under its driver's own name.

import { Section } from "./option-row";

export type DriverName = {
  title: string;
  section: Section;
  fold: string;
  hint?: string;
  words?: string;
};

const SCANNER = "Scanner";
const FILM = "Film scanning";

const advanced = (
  fold: string,
  title: string,
  more: Partial<DriverName> = {},
): DriverName => ({ fold, section: Section.Advanced, title, ...more });

const YDPI: DriverName = {
  fold: "Size and pages",
  section: Section.Scan,
  title: "Detail down the page",
  words: "y resolution vertical",
};

const INFRARED: DriverName = {
  fold: "Clean up",
  hint: "Uses the scanner's infrared light.",
  section: Section.Look,
  title: "Remove dust and scratches",
  words: "infrared fare ice",
};

const NAMES: ReadonlyMap<string, DriverName> = new Map(
  Object.entries({
    "analog-gain": advanced(SCANNER, "Sensor gain"),
    "auto-focus": advanced(FILM, "Focus automatically"),
    autofocus: advanced(FILM, "Focus automatically"),
    backtrack: advanced(SCANNER, "Pause when the computer is busy", {
      words: "buffer",
    }),
    "buffer-size": advanced(SCANNER, "Lines read at once"),
    buffermode: advanced(SCANNER, "Pause when the computer is busy"),
    "cal-exposure-time": advanced(FILM, "Exposure while calibrating"),
    calibrate: advanced(SCANNER, "Calibrate now"),
    calibration: advanced(SCANNER, "Calibrate before a scan"),
    "calibration-cache": advanced(SCANNER, "Keep the calibration"),
    "clear-calibration": advanced(SCANNER, "Forget the calibration"),
    exposure: advanced(FILM, "Exposure"),
    "exposure-time": advanced(FILM, "Exposure"),
    focus: advanced(FILM, "Focus"),
    "focus-position": advanced(FILM, "Focus"),
    "infra-red": INFRARED,
    infrared: INFRARED,
    lamp: advanced(SCANNER, "Lamp"),
    "lamp-off": advanced(SCANNER, "Turn the lamp off now"),
    "lamp-off-at-exit": advanced(SCANNER, "Turn the lamp off when done"),
    "lamp-off-scan": advanced(SCANNER, "Scan with the lamp off"),
    "lamp-off-time": advanced(SCANNER, "Turn the lamp off after (minutes)"),
    "lamp-switch": advanced(SCANNER, "Lamp"),
    "quality-cal": advanced(SCANNER, "Calibrate before a scan"),
    "scan-exposure-time": advanced(FILM, "Exposure"),
    "scan-exposure-time-b": advanced(FILM, "Blue exposure"),
    "scan-exposure-time-g": advanced(FILM, "Green exposure"),
    "scan-exposure-time-r": advanced(FILM, "Red exposure"),
    "scan-speed": advanced(SCANNER, "Scan speed"),
    speed: advanced(SCANNER, "Scan speed"),
    "warmup-time": advanced(SCANNER, "Warm up the lamp (seconds)"),
    y_resolution: YDPI,
    "y-resolution": YDPI,
  } satisfies Record<string, DriverName>),
);

/** The plain name of the option a driver calls `name`. */
export const driverName = (name: string): DriverName | undefined =>
  NAMES.get(name);
