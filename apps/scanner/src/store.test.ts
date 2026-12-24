import { describe, expect, it } from "bun:test";

import { fakeStorage } from "./fake-scanner";
import { DOCUMENT_PRESET } from "./presets";
import { storeIn } from "./store";

const DEVICE = { kind: "scanner", model: "V600", name: "e:1", vendor: "Epson" };

describe(storeIn, () => {
  it("keeps the scanner and the presets", () => {
    const storage = fakeStorage();
    storeIn(storage, true).scanner.write(DEVICE);
    storeIn(storage, true).presets.write([DOCUMENT_PRESET]);
    expect(storeIn(storage, true).scanner.read()).toEqual(DEVICE);
    expect(storeIn(storage, true).presets.read()).toEqual([DOCUMENT_PRESET]);
  });

  it("starts with none, and forgets", () => {
    const store = storeIn(fakeStorage(), true);
    expect(store.scanner.read()).toBeUndefined();
    expect(store.presets.read()).toEqual([]);
    store.scanner.write(DEVICE);
    store.scanner.write(undefined);
    expect(store.scanner.read()).toBeUndefined();
  });

  it("reads what it can't understand as none", () => {
    const storage = fakeStorage();
    storage.setItem("scanner", "{");
    expect(storeIn(storage, true).scanner.read()).toBeUndefined();
  });
});
