// A preview or a scan from start to end: sets the scanner, scans, and makes
// the pages the settings ask for.

import type { Box } from "./boxes";
import {
  areaWithin,
  boxesOf,
  boxForPaper,
  facingPages,
  regionFor,
} from "./boxes";
import type { Turned } from "./documents";
import type { Region, Size, Step } from "./driver";
import {
  glassOf,
  holds,
  nearestDetail,
  optionNamed,
  regionOf,
  stepsFor,
} from "./driver";
import { recipeFor } from "./recipe";
import type {
  PageFile,
  Scanned,
  ScannerOption,
  ScannerService,
} from "./scanner-service";
import { ScannedKind } from "./scanner-service";
import type { Turns } from "./scanner-wire-types";
import type { Settings } from "./settings";

const MM_PER_INCH = 25.4;

/** A picture of the glass, with what is on it. */
export type Preview = {
  boxes: Box[];
  glass: Size;
  page: PageFile;
  /** The part of the glass on `page`. */
  region: Region;
  dpi: number;
};

/** A page made to the settings. */
export type ScannedPage = PageFile & {
  dpi: number;
  /** Quarter turns clockwise that put its text upright. */
  turned: Turned;
};

/** What the user hears of a scan, and how they stop it. */
export type Follow = {
  onOptions: (options: ScannerOption[]) => void;
  onProgress: (percent: number | undefined) => void;
  /** Hands over what cancels the scan under way. */
  onScanning: (cancel: () => void) => void;
};

export type Job = {
  follow: Follow;
  options: readonly ScannerOption[];
  service: ScannerService;
  settings: Settings;
};

/** A quick scan of the whole glass, or `undefined` if canceled. */
export const takePreview = async (job: Job): Promise<Preview | undefined> => {
  const { service, settings } = job;
  const dpi = nearestDetail(job.options, settings.previewDpi);
  const options = await setUp(job, { dpi, preview: true, region: undefined });
  try {
    const page = await scanPage(job);
    if (page === undefined) {
      return undefined;
    } else {
      const region = regionScanned(options, page, dpi);
      const glass = glassOf(options) ?? region;
      return {
        boxes: await findBoxes(service, settings, { dpi, glass, page, region }),
        dpi,
        glass,
        page,
        region,
      };
    }
  } finally {
    await service.finish();
  }
};

/** The boxes `settings` puts on a preview: its paper's, or what is found. */
export const findBoxes = async (
  service: ScannerService,
  settings: Pick<Settings, "paper" | "straighten">,
  { dpi, glass, page, region }: Omit<Preview, "boxes">,
): Promise<Box[]> => {
  const paper = boxForPaper(settings.paper, glass);
  if (paper === undefined) {
    const found = boxesOf(
      await service.findThings(page.path, dpi),
      region,
      settings.straighten,
    );
    return found.length === 0 ? [{ ...region, angle: 0, id: 1 }] : found;
  } else {
    return [paper];
  }
};

/** A color card as the scanner sent it. */
export type ScannedCard = { dpi: number; page: PageFile };

/**
 * Scans a color card with nothing changed, or gives `undefined` if canceled.
 * One of film is as small as a slide, so it is scanned finer, and `box` alone.
 */
export const scanCard = async (
  job: Job,
  box: Box | undefined,
): Promise<ScannedCard | undefined> => {
  const { options, service, settings } = job;
  const film = settings.source === "film";
  const glass = glassOf(options);
  const dpi = nearestDetail(options, film ? FILM_CARD_DPI : CARD_DPI);
  await setUp(
    {
      ...job,
      settings: {
        ...settings,
        colors: "color",
        deep: true,
        source: film ? "film" : "glass",
      },
    },
    {
      dpi,
      preview: false,
      region:
        film && box !== undefined && glass !== undefined
          ? regionFor([box], glass)
          : undefined,
    },
  );
  try {
    const page = await scanPage(job);
    return page === undefined ? undefined : { dpi, page };
  } finally {
    await service.finish();
  }
};

/** Plenty for a card's colors, each about a quarter inch or, on film, less. */
const CARD_DPI = 200;
const FILM_CARD_DPI = 1200;

export type ScanJob = Job & {
  /** What to scan, or none to find it on the scan. */
  boxes: readonly Box[];
  /** Takes each page as it is made, and which sheet it is from, from 0. */
  onPage: (page: ScannedPage, sheet: number) => void;
};

/** What a run of scans came to. */
export type Ran = {
  /** Whether the user stopped it. */
  canceled: boolean;
  sheets: number;
};

/**
 * Scans `boxes` in one pass of the glass, or every sheet in the feeder, whose
 * boxes come from the paper chosen or are found on each sheet.
 */
export const scanPages = async (job: ScanJob): Promise<Ran> => {
  const { onPage, service, settings } = job;
  const dpi = nearestDetail(job.options, settings.dpi);
  const fed = settings.source === "feeder";
  const glass = glassOf(job.options);
  const boxes = boxesToScan(job, glass);
  const options = await setUp(job, {
    dpi,
    preview: false,
    region:
      boxes.length === 0 || glass === undefined
        ? undefined
        : regionFor(boxes, glass),
  });
  try {
    let sheets = 0;
    let scanned = await scanSheet(job);
    while (scanned.kind === ScannedKind.Page) {
      const { page: raw } = scanned;
      const region = regionScanned(options, raw, dpi);
      const cut =
        boxes.length > 0
          ? boxes
          : await boxesFoundOn(service, settings, { dpi, page: raw, region });
      for (const box of settings.facing ? cut.flatMap(facingPages) : cut) {
        const { blank, page } = await service.develop(
          raw.path,
          recipeFor(settings, dpi, areaWithin(box, region)),
        );
        if (fed && settings.skipBlank && blank) {
          await service.remove([page.path]);
        } else {
          const turned =
            settings.turns === "text"
              ? TURNED[await service.findUpright(page.path, dpi)]
              : 0;
          onPage({ ...page, dpi, turned }, sheets);
        }
      }
      await service.remove([raw.path]);
      sheets += 1;
      if (fed) {
        scanned = await scanSheet(job);
      } else {
        break;
      }
    }
    return { canceled: scanned.kind === ScannedKind.Canceled, sheets };
  } finally {
    await service.finish();
  }
};

/** The boxes drawn, else the paper's. A feeder's sheets have only the paper's. */
const boxesToScan = (
  { boxes, settings }: ScanJob,
  glass: Size | undefined,
): readonly Box[] => {
  if (settings.source !== "feeder" && boxes.length > 0) {
    return boxes;
  } else {
    const paper =
      glass === undefined ? undefined : boxForPaper(settings.paper, glass);
    return paper === undefined ? [] : [paper];
  }
};

/**
 * What lies on a scan. A sheet from the feeder is one page, so more than one
 * thing found on it is what is printed there.
 */
const boxesFoundOn = async (
  service: ScannerService,
  settings: Settings,
  scanned: Pick<Preview, "dpi" | "page" | "region">,
): Promise<Box[]> => {
  const boxes = await findBoxes(service, settings, {
    ...scanned,
    glass: scanned.region,
  });
  return settings.source === "feeder" && boxes.length > 1
    ? [{ ...scanned.region, angle: 0, id: 1 }]
    : boxes;
};

/** Sets the scanner for a scan and gives its options after. */
const setUp = async (
  { follow, options, service, settings }: Job,
  wanted: { dpi: number; preview: boolean; region: Region | undefined },
): Promise<readonly ScannerOption[]> => {
  let now = options;
  for (const step of stepsFor(options, { ...wanted, settings })) {
    const option = settable(now, step);
    if (option !== undefined) {
      const set = await service.set(option.option, step.value);
      now = set;
      follow.onOptions(set);
    }
  }
  return now;
};

/** The option `step` sets, unless the scanner lacks it or it is so already. */
const settable = (
  options: readonly ScannerOption[],
  { name, value }: Step,
): ScannerOption | undefined => {
  const option = optionNamed(options, name);
  return option?.active === true && option.settable && !holds(option, value)
    ? option
    : undefined;
};

const TURNED: Record<Turns, Turned> = { half: 2, left: 3, none: 0, right: 1 };

/** One page as the scanner sent it; none if canceled. */
const scanPage = async (job: Job): Promise<PageFile | undefined> => {
  const scanned = await scanSheet(job);
  return scanned.kind === ScannedKind.Page ? scanned.page : undefined;
};

const scanSheet = ({ follow, service }: Job): Promise<Scanned> => {
  const { cancel, done } = service.scan(follow.onProgress);
  follow.onScanning(cancel);
  return done;
};

/** The part of the glass on a scan, by its own size if the driver won't say. */
const regionScanned = (
  options: readonly ScannerOption[],
  page: PageFile,
  dpi: number,
): Region =>
  regionOf(options) ?? {
    height: (page.height / dpi) * MM_PER_INCH,
    width: (page.width / dpi) * MM_PER_INCH,
    x: 0,
    y: 0,
  };
