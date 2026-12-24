// A scanner service for the tests, over the options SANE's own test scanner
// reports (`test-scanner.json`, as `domicile-scanner` read them).

import { mock } from "bun:test";
import { z } from "zod";

import type { ScannerOption, ScannerService } from "./scanner-service";
import { Saved, Scanned } from "./scanner-service";
import { scannerOptionSchema } from "./scanner-wire-schemas";
import type { FileToSave, Value } from "./scanner-wire-types";
import reported from "./test-scanner.json";

const OPTIONS = z.array(scannerOptionSchema).parse(reported);

/** The test scanner's options, with `values` set by name. */
export const testScanner = (
  values: Record<string, ScannerOption["value"]> = {},
): ScannerOption[] =>
  OPTIONS.map((option) => {
    const value = values[option.name];
    return value === undefined ? option : { ...option, value };
  });

/** An option of some other scanner. */
export const scannerOption = (
  name: string,
  more: Partial<ScannerOption> = {},
): ScannerOption => ({
  active: true,
  advanced: false,
  automatic: false,
  description: "",
  group: undefined,
  kind: "text",
  length: 1,
  limits: { type: "any" },
  name,
  option: 1,
  settable: true,
  title: name,
  unit: "none",
  value: undefined,
  ...more,
});

const NOTHING = {
  blue: Array.from({ length: 256 }, () => 0),
  green: Array.from({ length: 256 }, () => 0),
  red: Array.from({ length: 256 }, () => 0),
};

/** A card in the middle of the glass. */
const CARD_CORNERS = [
  { x: 0.2, y: 0.2 },
  { x: 0.8, y: 0.2 },
  { x: 0.8, y: 0.6 },
  { x: 0.2, y: 0.6 },
] as const;

/**
 * A service with one scanner and one page on its glass. A set option holds
 * its value, and every page it is asked for gets a path of its own.
 */
export const fakeService = (
  over: Partial<ScannerService> = {},
): ScannerService => {
  let options = testScanner();
  let pages = 0;
  const page = () => {
    pages += 1;
    return { height: 200, path: `/pages/${String(pages)}.png`, width: 200 };
  };
  const added = async () => [{ ...page(), dpi: 300 }];
  return {
    add: mock(added),
    blank: mock(added),
    develop: mock(async () => ({
      blank: false,
      histogram: NOTHING,
      page: page(),
    })),
    devices: mock(async () => [
      {
        kind: "flatbed scanner",
        model: "ET-3760",
        name: "test:0",
        vendor: "Epson",
      },
    ]),
    findCard: mock(async () => CARD_CORNERS),
    findThings: mock(async () => [
      { angle: 2, height: 0.5, width: 0.5, x: 0.1, y: 0.1 },
    ]),
    findUpright: mock(async () => "none" as const),
    finish: mock(async () => undefined),
    makeProfile: mock(async ({ name }) => `/profiles/${name}.icc`),
    measureCard: mock(async () => ({
      after: { largest: 3.2, usual: 0.8 },
      before: { largest: 21.4, usual: 8.1 },
      colors: [
        {
          after: "#808080",
          before: "#707060",
          column: 3,
          known: "#808081",
          row: undefined,
        },
      ],
    })),
    open: mock(async () => options),
    prepare: mock(async () => ({
      bytes: 100_000,
      firstLine: "Harbor Hardware",
      plainBytes: 1_000_000,
      text: "read" as const,
    })),
    press: mock(async () => options),
    profiles: mock(async () => []),
    refresh: mock(async () => options),
    remove: mock(async () => undefined),
    save: mock(async (files: readonly FileToSave[]) =>
      Saved.Saved(files.map(({ path }) => ({ bytes: 100_000, path }))),
    ),
    scan: mock(() => ({
      cancel: mock(),
      done: Promise.resolve(Scanned.Page(page())),
    })),
    set: mock((id, value) => {
      options = options.map((option) =>
        option.option === id
          ? {
              ...option,
              value:
                value.type === "numbers"
                  ? { ...value, values: [...value.values] }
                  : value,
            }
          : option,
      );
      return Promise.resolve(options);
    }),
    setAutomatic: mock(async () => options),
    tidy: mock(async () => undefined),
    ...over,
  };
};

/**
 * The options, read and set, of a scanner set to `source` (`Flatbed` or `ADF`).
 * Its feeder takes longer paper than its glass.
 */
export const longFeeder = (source: string) => {
  const optionsFrom = (from: string) => {
    const edge = (name: string, option: number, max: number, at: number) =>
      scannerOption(name, {
        kind: "decimal",
        limits: { max, min: 0, step: 0, type: "range" },
        option,
        unit: "millimeters",
        value: { type: "numbers", values: [at] },
      });
    const length = from === "ADF" ? 356 : 297;
    return [
      scannerOption("source", {
        limits: { type: "texts", values: ["Flatbed", "ADF"] },
        value: { text: from, type: "text" },
      }),
      edge("tl-x", 2, 216, 0),
      edge("tl-y", 3, length, 0),
      edge("br-x", 4, 216, 216),
      edge("br-y", 5, length, length),
    ];
  };
  let options = optionsFrom(source);
  return {
    refresh: () => Promise.resolve(options),
    set: mock((id: number, value: Value) => {
      options =
        value.type === "text"
          ? optionsFrom(value.text)
          : options.map((option) =>
              option.option === id
                ? {
                    ...option,
                    value:
                      value.type === "numbers"
                        ? { ...value, values: [...value.values] }
                        : value,
                  }
                : option,
            );
      return Promise.resolve(options);
    }),
  };
};

/** An empty `localStorage`. */
export const fakeStorage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    removeItem: (key: string) => {
      kept.delete(key);
    },
    setItem: (key: string, value: string) => {
      kept.set(key, value);
    },
  };
};
