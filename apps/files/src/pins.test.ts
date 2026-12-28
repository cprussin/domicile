import { describe, expect, it } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";

import { fakeStorage } from "./fake-files";
import { movedTo, pinsIn } from "./pins";

describe(pinsIn, () => {
  it("keeps the folders for the next window", () => {
    const storage = fakeStorage();
    expect(pinsIn(storage).read()).toEqual([]);
    pinsIn(storage).write(["/b", "/a"]);
    expect(pinsIn(storage).read()).toEqual(["/b", "/a"]);
  });

  it("starts afresh from what it can't read, and says so", () => {
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.setItem("pins", '{"a": 9}');
    expect(pinsIn(storage).read()).toEqual([]);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe(movedTo, () => {
  const pins = ["/a", "/b", "/c"];

  it("puts one where another is, from either side", () => {
    expect(movedTo(pins, "/a", "/c")).toEqual(["/b", "/c", "/a"]);
    expect(movedTo(pins, "/c", "/a")).toEqual(["/c", "/a", "/b"]);
    expect(movedTo(pins, "/b", "/b")).toEqual(pins);
  });

  it("leaves them alone once either is gone", () => {
    expect(movedTo(pins, "/z", "/a")).toEqual(pins);
    expect(movedTo(pins, "/a", "/z")).toEqual(pins);
  });
});
