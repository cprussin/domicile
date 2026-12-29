import { describe, expect, it } from "bun:test";

import { clipIn } from "./clip";
import { fakeStorage } from "./fake-files";

describe(clipIn, () => {
  it("is shared by windows, until it is emptied", () => {
    const storage = fakeStorage();
    expect(clipIn(storage).read()).toBeUndefined();
    const carried = { cut: true, paths: ["/f/a"] };
    clipIn(storage).write(carried);
    expect(clipIn(storage).read()).toEqual(carried);
    clipIn(storage).write(undefined);
    expect(clipIn(storage).read()).toBeUndefined();
  });
});
