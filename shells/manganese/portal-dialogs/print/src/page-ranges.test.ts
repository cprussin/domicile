import { describe, expect, it } from "bun:test";

import { pageRanges } from "./page-ranges";

/** The highest page number a printer takes: IPP counts pages in an `i32`. */
const LAST_PAGE = 2_147_483_647;

describe("pageRanges", () => {
  it("ends a range past the highest page number there", () => {
    expect(pageRanges("5-3000000000")).toEqual([{ first: 5, last: LAST_PAGE }]);
  });

  it("refuses a page past the highest page number", () => {
    expect(pageRanges("3000000000")).toBeUndefined();
  });
});
