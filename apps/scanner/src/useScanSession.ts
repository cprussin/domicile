// One scanner's settings, its preview and the scans made with it.

import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import type { Box } from "./boxes";
import { boxForPaper } from "./boxes";
import { glassOf } from "./driver";
import type { Preset } from "./presets";
import { DOCUMENT_PRESET } from "./presets";
import type { Follow, Preview, ScannedPage } from "./scan-job";
import { findBoxes, scanPages, takePreview } from "./scan-job";
import type { ScannerOption, ScannerService } from "./scanner-service";
import type { Value } from "./scanner-wire-types";
import type { Settings } from "./settings";
import type { Failure } from "./trouble";
import { failureOf } from "./trouble";

/** What the scanner is doing. */
export enum BusyKind {
  Idle,
  Previewing,
  Scanning,
}

export const Busy = {
  Idle: () => ({ kind: BusyKind.Idle as const }),
  /** `percent` is `undefined` until the scanner says. */
  Previewing: (percent: number | undefined) => ({
    kind: BusyKind.Previewing as const,
    percent,
  }),
  Scanning: (percent: number | undefined, pages: number) => ({
    kind: BusyKind.Scanning as const,
    /** The pages done. */
    pages,
    percent,
  }),
};

export type Busy = ReturnType<(typeof Busy)[keyof typeof Busy]>;

export type ScanSession = {
  options: readonly ScannerOption[];
  settings: Settings;
  preset: Preset;
  /** Whether the settings are no longer the preset's. */
  changed: boolean;
  change: (settings: Partial<Settings>) => void;
  choose: (preset: Preset) => void;
  setDriver: (option: ScannerOption, value: Value) => void;
  setDriverAutomatic: (option: ScannerOption) => void;
  press: (option: ScannerOption) => void;

  preview: Preview | undefined;
  /** What will be scanned. Empty until found or drawn. */
  boxes: readonly Box[];
  selected: Box | undefined;
  select: (id: number) => void;
  /** Puts boxes the user drew in place of the ones found. */
  draw: (boxes: Box[]) => void;
  /** Finds the boxes on the preview again. */
  findAgain: () => void;

  busy: Busy;
  takePreview: () => Promise<void>;
  /** Resolves with whether it made any page. */
  scan: () => Promise<boolean>;
  /** Stops the scan under way. */
  cancel: () => void;
  failure: Failure | undefined;
  fail: (error: unknown, doing: string) => void;
  dismiss: () => void;
};

type Options = {
  service: ScannerService;
  /** The scanner's options as it opened. */
  opened: readonly ScannerOption[];
  onPage: (page: ScannedPage) => void;
};

type Bed = {
  preview: Preview | undefined;
  drawn: readonly Box[] | undefined;
  selected: number;
};

const EMPTY: Bed = { drawn: undefined, preview: undefined, selected: 1 };

export const useScanSession = ({
  onPage,
  opened,
  service,
}: Options): ScanSession => {
  const [options, setOptions] = useState(opened);
  const [preset, setPreset] = useState(DOCUMENT_PRESET);
  const [settings, setSettings] = useState(preset.settings);
  const [bed, changeBed] = useReducer(
    (now: Bed, change: Partial<Bed>) => ({ ...now, ...change }),
    EMPTY,
  );
  const [busy, setBusy] = useState<Busy>(Busy.Idle);
  const [failure, setFailure] = useState<Failure>();
  const cancel = useRef<(() => void) | undefined>(undefined);
  // Kept here as well as in `busy`, so a second press before React renders
  // starts no second scan.
  const working = useRef(false);

  const fail = useCallback((error: unknown, doing: string) => {
    setFailure(failureOf(error, doing));
  }, []);

  const glass = useMemo(() => glassOf(options), [options]);
  const boxes = useMemo(
    () => bed.drawn ?? boxesOn(settings, glass, bed.preview),
    [bed, settings, glass],
  );

  const dropPreview = useCallback(
    (preview: Preview | undefined) => {
      if (preview !== undefined) {
        service.remove([preview.page.path]).catch((error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: the service deletes the rest when it ends
          console.error("cannot delete the last preview", error);
        });
      }
    },
    [service],
  );

  /** Finds what is on `preview`, for `wanted`'s paper and straightening. */
  const refind = useCallback(
    (preview: Preview, wanted: Settings) => {
      findBoxes(service, wanted, preview).then(
        (found) => {
          changeBed({
            drawn: undefined,
            preview: { ...preview, boxes: found },
            selected: 1,
          });
        },
        (error: unknown) => {
          fail(error, "Can't find the page's edges");
        },
      );
    },
    [service, fail],
  );

  const apply = useCallback(
    (next: Settings) => {
      setSettings(next);
      if (
        next.paper !== settings.paper ||
        next.straighten !== settings.straighten
      ) {
        if (bed.preview === undefined) {
          changeBed({ drawn: undefined, selected: 1 });
        } else {
          refind(bed.preview, next);
        }
      }
    },
    [settings, bed, refind],
  );

  /** Runs one preview or scan, telling the user how it goes. */
  const work = useCallback(
    async <Done>(
      start: (percent: number | undefined) => Busy,
      doing: string,
      job: (follow: Follow) => Promise<Done>,
    ): Promise<Done | undefined> => {
      if (working.current) {
        return undefined;
      } else {
        working.current = true;
        setFailure(undefined);
        setBusy(start(undefined));
        try {
          return await job({
            onOptions: setOptions,
            onProgress: (percent) => {
              setBusy(start(percent));
            },
            onScanning: (stop) => {
              cancel.current = stop;
            },
          });
        } catch (error) {
          fail(error, doing);
          return undefined;
        } finally {
          cancel.current = undefined;
          working.current = false;
          setBusy(Busy.Idle());
        }
      }
    },
    [fail],
  );

  const preview = async (): Promise<void> => {
    const taken = await work(
      Busy.Previewing,
      "Can't take a preview",
      (follow) => takePreview({ follow, options, service, settings }),
    );
    if (taken !== undefined) {
      dropPreview(bed.preview);
      changeBed({
        preview: taken,
        ...(settings.paper === "custom"
          ? {}
          : { drawn: undefined, selected: 1 }),
      });
    }
  };

  const scan = async () => {
    let pages = 0;
    await work(
      (percent) => Busy.Scanning(percent, pages),
      "Can't scan",
      (follow) =>
        scanPages({
          boxes,
          follow,
          onPage: (page) => {
            pages += 1;
            onPage(page);
          },
          options,
          service,
          settings,
        }),
    );
    if (pages > 0) {
      // The next page lies elsewhere on the glass, so it is found anew.
      dropPreview(bed.preview);
      changeBed(settings.paper === "custom" ? { preview: undefined } : EMPTY);
    }
    return pages > 0;
  };

  const setOption = (
    option: ScannerOption,
    set: () => Promise<ScannerOption[]>,
  ) => {
    set().then(setOptions, (error: unknown) => {
      fail(error, `Can't change ${option.title}`);
    });
  };

  return {
    boxes,
    busy,
    cancel: () => {
      cancel.current?.();
    },
    change: (change) => {
      apply({ ...settings, ...change });
    },
    changed: JSON.stringify(settings) !== JSON.stringify(preset.settings),
    choose: (next) => {
      setPreset(next);
      apply(next.settings);
    },
    dismiss: () => {
      setFailure(undefined);
    },
    draw: (drawn) => {
      changeBed({ drawn });
    },
    fail,
    failure,
    findAgain: () => {
      if (bed.preview !== undefined) {
        refind(bed.preview, { ...settings, paper: "find" });
      }
    },
    options,
    preset,
    press: (option) => {
      setOption(option, () => service.press(option.option));
    },
    preview: bed.preview,
    scan,
    select: (selected) => {
      changeBed({ selected });
    },
    selected: boxes.find(({ id }) => id === bed.selected) ?? boxes[0],
    setDriver: (option, value) => {
      setSettings({
        ...settings,
        driver: { ...settings.driver, [option.name]: valueKept(value) },
      });
      setOption(option, () => service.set(option.option, value));
    },
    setDriverAutomatic: (option) => {
      const { [option.name]: _set, ...driver } = settings.driver;
      setSettings({ ...settings, driver });
      setOption(option, () => service.setAutomatic(option.option));
    },
    settings,
    takePreview: preview,
  };
};

/** The boxes there are before any is drawn. */
const boxesOn = (
  settings: Settings,
  glass: ReturnType<typeof glassOf>,
  preview: Preview | undefined,
): readonly Box[] => {
  if (settings.paper === "find") {
    return preview?.boxes ?? [];
  } else if (glass === undefined) {
    return [];
  } else {
    // Custom starts from the whole glass, for the user to make smaller.
    const paper = settings.paper === "custom" ? "whole" : settings.paper;
    const box = boxForPaper(paper, glass);
    return box === undefined ? [] : [box];
  }
};

const valueKept = (value: Value): Settings["driver"][string] =>
  value.type === "numbers" ? { ...value, values: [...value.values] } : value;
