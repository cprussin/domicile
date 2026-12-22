import { describe, expect, it } from "bun:test";

import { listedIdsOf } from "./listed-ids";

describe("listedIdsOf", () => {
  it("gives the desk's windows the ids the compositor lists them by", () => {
    expect(
      listedIdsOf(
        [{ appId: "app-1", toplevelId: "kD3m" }],
        [{ id: "1", toplevelId: "Xy7p" }],
      ),
    ).toStrictEqual(
      new Map([
        ["app:app-1", "kD3m"],
        ["browser:1", "Xy7p"],
      ]),
    );
  });

  it("leaves out a window it has yet to list", () => {
    expect(
      listedIdsOf(
        [{ appId: "app-1", toplevelId: undefined }],
        [{ id: "1", toplevelId: undefined }],
      ),
    ).toStrictEqual(new Map());
  });
});
