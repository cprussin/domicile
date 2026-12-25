import { describe, expect, it, mock } from "bun:test";

import { scanBothSides } from "./both-sides";
import type { ScannedPage } from "./scan-job";

const page = (name: string): ScannedPage => ({
  dpi: 300,
  height: 10,
  path: name,
  turned: 0,
  width: 10,
});

/** A feeder whose runs give these sheets, each a page's name or left blank. */
const scanned = async (
  runs: readonly (readonly (string | undefined)[])[],
  { canceled = false, turned = true } = {},
) => {
  const held: string[][] = [];
  const put: string[] = [];
  const onUneven = mock();
  let run = 0;
  await scanBothSides({
    hold: (pages) => held.push(pages.map(({ path }) => path)),
    onUneven,
    put: ({ path }) => put.push(path),
    run: (take) => {
      const sheets = runs[run] ?? [];
      run += 1;
      sheets.forEach((name, sheet) => {
        if (name !== undefined) {
          take(page(name), sheet);
        }
      });
      return Promise.resolve({
        canceled: canceled && run === runs.length,
        sheets: sheets.length,
      });
    },
    turnedOver: () => Promise.resolve(turned),
  });
  return { held, onUneven, put, runs: run };
};

describe(scanBothSides, () => {
  it("puts each back after its front, the last sheet's back first", async () => {
    const { onUneven, put } = await scanned([
      ["1", "3", "5"],
      ["6", "4", "2"],
    ]);
    expect(put).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(onUneven).not.toHaveBeenCalled();
  });

  it("holds the pages until it puts them", async () => {
    const { held } = await scanned([
      ["1", "3"],
      ["4", "2"],
    ]);
    expect(held).toEqual([
      ["1"],
      ["1", "3"],
      ["1", "3", "4"],
      ["1", "3", "2", "4"],
      [],
    ]);
  });

  it("keeps the order past a side left out as blank", async () => {
    const { put } = await scanned([
      ["1", undefined, "5"],
      [undefined, "4", "2"],
    ]);
    expect(put).toEqual(["1", "2", "4", "5"]);
  });

  it("says so when a sheet was missed, and keeps every page", async () => {
    const { onUneven, put } = await scanned([
      ["1", "3", "5"],
      ["6", "2"],
    ]);
    expect(put).toEqual(["1", "3", "5", "2", "6"]);
    expect(onUneven).toHaveBeenCalledTimes(1);
  });

  it("keeps only the fronts when the stack is not turned over", async () => {
    const { put, runs } = await scanned([["1", "3"], ["4"]], { turned: false });
    expect(put).toEqual(["1", "3"]);
    expect(runs).toBe(1);
  });

  it("asks for no backs after a stop, or with nothing scanned", async () => {
    expect((await scanned([["1"]], { canceled: true })).runs).toBe(1);
    expect((await scanned([[]])).runs).toBe(1);
  });

  it("keeps the fronts when the backs fail", async () => {
    const put = mock();
    let run = 0;
    const scanning = scanBothSides({
      hold: mock(),
      onUneven: mock(),
      put,
      run: (take) => {
        run += 1;
        if (run === 1) {
          take(page("1"), 0);
          return Promise.resolve({ canceled: false, sheets: 1 });
        } else {
          return Promise.reject(new Error("jammed"));
        }
      },
      turnedOver: () => Promise.resolve(true),
    });
    await expect(scanning).rejects.toThrow("jammed");
    expect(put).toHaveBeenCalledTimes(1);
  });
});
