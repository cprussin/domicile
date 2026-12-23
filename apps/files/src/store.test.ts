import { describe, expect, it } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";

import { Sort } from "./entry";
import { fakeStorage } from "./fake-files";
import { DEFAULT_LOOK, storeIn, View } from "./store";

describe(storeIn, () => {
  it("keeps how files are shown for the next window", () => {
    const storage = fakeStorage();
    expect(storeIn(storage).read()).toEqual(DEFAULT_LOOK);
    const look = {
      hidden: true,
      preview: false,
      sort: Sort.Newest,
      view: View.List,
    };
    storeIn(storage).write(look);
    expect(storeIn(storage).read()).toEqual(look);
  });

  it("starts afresh from what it can't read, and says so", () => {
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.setItem("look", '{"view": 9}');
    expect(storeIn(storage).read()).toEqual(DEFAULT_LOOK);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
