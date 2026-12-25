import { describe, expect, it, mock } from "bun:test";

import { fakeService, longFeeder, testScanner } from "./fake-scanner";
import type { ScannedPage } from "./scan-job";
import { scanCard, scanPages, takePreview } from "./scan-job";
import type { ScannerService } from "./scanner-service";
import { Scanned } from "./scanner-service";
import type { Settings } from "./settings";
import { DOCUMENT } from "./settings";

const FOLLOW = {
  isStopped: () => false,
  onOptions: () => {
    /* not under test */
  },
  onProgress: () => {
    /* not under test */
  },
  onScanning: () => {
    /* not under test */
  },
};

const BOX = { angle: 0, height: 60, id: 1, width: 40, x: 20, y: 30 };

const PAGE = { height: 100, path: "/pages/raw.png", width: 100 };

const job = (service: ScannerService, settings: Partial<Settings> = {}) => ({
  follow: FOLLOW,
  service,
  settings: { ...DOCUMENT, ...settings },
});

/** Every value set, by option name. */
const setBy = (service: ScannerService) =>
  Object.fromEntries(
    (service.set as ReturnType<typeof mock>).mock.calls.map(([id, value]) => [
      testScanner().find(({ option }) => option === id)?.name,
      value,
    ]),
  );

/** A feeder holding `sheets`. */
const feeder = (sheets: number) => {
  let left = sheets;
  return mock(() => {
    left -= 1;
    return {
      cancel: mock(),
      done: Promise.resolve(
        left < 0 ? Scanned.FeederEmpty() : Scanned.Page(PAGE),
      ),
    };
  });
};

describe(takePreview, () => {
  it("scans the whole glass coarsely and finds what is on it", async () => {
    const service = fakeService();
    const preview = await takePreview(job(service));
    expect(setBy(service)).toMatchObject({
      "br-x": { values: [200] },
      "br-y": { values: [200] },
      mode: { text: "Color" },
      resolution: { values: [75] },
    });
    expect(preview).toMatchObject({
      boxes: [{ angle: 2, height: 100, width: 100, x: 20, y: 20 }],
      dpi: 75,
      glass: { height: 200, width: 200 },
    });
    expect(service.finish).toHaveBeenCalledTimes(1);
  });

  it("boxes the whole glass when it finds nothing", async () => {
    const service = fakeService({ findThings: () => Promise.resolve([]) });
    expect((await takePreview(job(service)))?.boxes).toEqual([
      { angle: 0, height: 200, id: 1, width: 200, x: 0, y: 0 },
    ]);
  });

  it("boxes the paper chosen without looking for it", async () => {
    const service = fakeService();
    const preview = await takePreview(job(service, { paper: "a5" }));
    expect(preview?.boxes).toMatchObject([{ height: 200, width: 148 }]);
    expect(service.findThings).not.toHaveBeenCalled();
  });

  it("has nothing to show when canceled, and lets the scanner go", async () => {
    const service = fakeService({
      scan: () => ({
        cancel: mock(),
        done: Promise.resolve(Scanned.Canceled()),
      }),
    });
    expect(await takePreview(job(service))).toBeUndefined();
    expect(service.finish).toHaveBeenCalledTimes(1);
  });

  it("lets the scanner go when the scan fails", async () => {
    const service = fakeService({
      scan: () => ({
        cancel: mock(),
        done: Promise.reject(new Error("jammed")),
      }),
    });
    await expect(takePreview(job(service))).rejects.toThrow("jammed");
    expect(service.finish).toHaveBeenCalledTimes(1);
  });
});

describe(scanCard, () => {
  it("scans the whole glass in color, whatever the scan is set to", async () => {
    const service = fakeService();
    const card = await scanCard(
      job(service, { colors: "gray", dpi: 600, source: "feeder" }),
      BOX,
    );
    expect(setBy(service)).toMatchObject({
      "br-x": { values: [200] },
      "br-y": { values: [200] },
      mode: { text: "Color" },
    });
    expect(card?.dpi).toBe(200);
    expect(service.finish).toHaveBeenCalledTimes(1);
  });
});

describe(scanPages, () => {
  const scanned = async (
    service: ScannerService,
    settings: Partial<Settings> = {},
    boxes = [BOX],
    onUnturned = mock(),
  ) => {
    const pages: ScannedPage[] = [];
    await scanPages({
      ...job(service, settings),
      boxes,
      onPage: (page) => pages.push(page),
      onUnturned,
    });
    return pages;
  };

  it("keeps a page its text can't turn, and says so", async () => {
    const onUnturned = mock();
    const missing = new Error("Tesseract is missing");
    const service = fakeService({
      findUpright: mock(() =>
        Promise.resolve("left" as const),
      ).mockImplementationOnce(() => Promise.reject(missing)),
      scan: feeder(2),
    });
    const settings = { source: "feeder", turns: "text" } as const;
    expect(await scanned(service, settings, [], onUnturned)).toMatchObject([
      { turned: 0 },
      { turned: 3 },
    ]);
    expect(onUnturned.mock.calls).toEqual([[missing]]);
  });

  it("turns a page by its text when asked", async () => {
    const service = fakeService({
      findUpright: mock(() => Promise.resolve("left" as const)),
    });
    expect(await scanned(service, { turns: "text" })).toMatchObject([
      { turned: 3 },
    ]);
    expect(service.develop).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ turns: "none" }),
    );
    expect(await scanned(service)).toMatchObject([{ turned: 0 }]);
    expect(service.findUpright).toHaveBeenCalledTimes(1);
  });

  it("scans only the part of the glass the boxes cover, once", async () => {
    const service = fakeService();
    const other = { ...BOX, id: 2, x: 100 };
    const pages = await scanned(service, {}, [BOX, other]);
    expect(setBy(service)).toMatchObject({
      "br-x": { values: [140] },
      "br-y": { values: [90] },
      resolution: { values: [300] },
      "tl-x": { values: [20] },
      "tl-y": { values: [30] },
    });
    expect(service.scan).toHaveBeenCalledTimes(1);
    expect(pages).toHaveLength(2);
    expect(service.develop).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        area: {
          angle: 0,
          height: 1,
          width: expect.closeTo(1 / 3),
          x: expect.closeTo(2 / 3),
          y: 0,
        },
      }),
    );
  });

  it("finds the pages on the scan when there was no preview", async () => {
    const service = fakeService();
    expect(await scanned(service, {}, [])).toHaveLength(1);
    expect(service.findThings).toHaveBeenCalledTimes(1);
  });

  it("deletes what the scanner sent once its pages are made", async () => {
    const service = fakeService({
      scan: () => ({
        cancel: mock(),
        done: Promise.resolve(Scanned.Page(PAGE)),
      }),
    });
    await scanned(service);
    expect(service.remove).toHaveBeenCalledWith([PAGE.path]);
  });

  it("splits an open book", async () => {
    expect(await scanned(fakeService(), { facing: true })).toHaveLength(2);
  });

  it("empties the feeder", async () => {
    const service = fakeService({ scan: feeder(3) });
    expect(await scanned(service, { source: "feeder" })).toHaveLength(3);
    expect(setBy(service)).toMatchObject({
      source: { text: "Automatic Document Feeder" },
    });
  });

  it("scans a feeder's whole length, though the glass is shorter", async () => {
    const service = fakeService({ ...longFeeder("Flatbed"), scan: feeder(1) });
    await scanned(service, { paper: "legal", source: "feeder" }, []);
    expect(service.develop).toHaveBeenCalledWith(
      PAGE.path,
      expect.objectContaining({
        area: { angle: 0, height: 1, width: 1, x: 0, y: 0 },
      }),
    );
    const [, , , , bottom] = await service.refresh();
    expect(bottom?.value).toEqual({
      type: "numbers",
      values: [expect.closeTo(355.6)],
    });
  });

  it("scans the whole glass for a custom area not drawn yet", async () => {
    const service = fakeService();
    await scanned(service, { paper: "custom" }, []);
    expect(service.findThings).not.toHaveBeenCalled();
    expect(setBy(service)).toMatchObject({
      "br-x": { values: [200] },
      "br-y": { values: [200] },
    });
  });

  it("pulls in no sheet once stopped", async () => {
    let stopped = false;
    const service = fakeService({ scan: feeder(3) });
    const { develop } = service;
    const onPage = mock();
    const ran = await scanPages({
      ...job(
        {
          ...service,
          develop: (...asked) => {
            stopped = true;
            return develop(...asked);
          },
        },
        { source: "feeder" },
      ),
      boxes: [],
      follow: { ...FOLLOW, isStopped: () => stopped },
      onPage,
      onUnturned: mock(),
    });
    expect(ran).toEqual({ canceled: true, sheets: 1 });
    expect(service.scan).toHaveBeenCalledTimes(1);
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(service.finish).toHaveBeenCalledTimes(1);
  });

  it("takes a sheet whole when several things are found on it", async () => {
    const thing = { angle: 0, height: 0.2, width: 0.2, x: 0, y: 0 };
    const service = fakeService({
      findThings: () => Promise.resolve([thing, { ...thing, x: 0.5 }]),
      scan: feeder(1),
    });
    expect(await scanned(service, { source: "feeder" })).toHaveLength(1);
    expect(service.develop).toHaveBeenCalledWith(
      PAGE.path,
      expect.objectContaining({
        area: { angle: 0, height: 1, width: 1, x: 0, y: 0 },
      }),
    );
  });

  it("skips a feeder's blank sheets, unless told not to", async () => {
    const blank = () => {
      const service = fakeService({ scan: feeder(1) });
      const { develop } = service;
      return {
        ...service,
        develop: async (from: string) => ({
          ...(await develop(from, {})),
          blank: true,
        }),
      };
    };
    expect(await scanned(blank(), { source: "feeder" })).toHaveLength(0);
    expect(
      await scanned(blank(), { skipBlank: false, source: "feeder" }),
    ).toHaveLength(1);
  });
});
