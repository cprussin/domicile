import { describe, expect, it } from "bun:test";

import { servedModules } from "./served-modules.ts";

describe(servedModules, () => {
  it("answers every name Electron gives its module with the one module", () => {
    const electron = { app: {} };
    const served = servedModules(electron);

    // Ente asks for electron/common in its main, as Electron's docs show.
    for (const name of [
      "electron",
      "electron/common",
      "electron/main",
      "electron/renderer",
      "electron/utility",
    ]) {
      expect(served[name]).toBe(electron);
    }
  });

  it("answers domain with none around the app, and says why it can't make one", () => {
    const { "node:domain": prefixed, domain } = servedModules({});

    expect(domain).toMatchObject({ active: null });
    expect(prefixed).toBe(domain);
    const { create, Domain } = domain as {
      create: () => void;
      Domain: new () => object;
    };
    expect(create).toThrow("without Node's domains");
    expect(() => new Domain()).toThrow("without Node's domains");
  });
});
