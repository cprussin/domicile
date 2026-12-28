import { describe, expect, it } from "bun:test";

import type { EngineRequest } from "../engine.ts";
import { createSchemeRegistration } from "./schemes.ts";

const setUp = () => {
  const sent: EngineRequest[] = [];
  const register = createSchemeRegistration({
    refuse: (why) => {
      throw new Error(why);
    },
    send: (request) => {
      sent.push(request);
    },
  });
  return { register, sent };
};

describe(createSchemeRegistration, () => {
  it("has the engine register each scheme with the privileges it grants", () => {
    const { register, sent } = setUp();

    register([
      {
        privileges: { corsEnabled: true, secure: true, standard: true },
        scheme: "cowork-artifact",
      },
      {
        privileges: { allowServiceWorkers: true, secure: true, standard: true },
        scheme: "vscode-webview",
      },
      // `stream` isn't granted yet, and a privilege may be turned down.
      { privileges: { bypassCSP: false, stream: true }, scheme: "app" },
      { scheme: "plain" },
    ]);

    expect(sent).toEqual([
      {
        schemes: [
          {
            privileges: ["standard", "secure", "corsEnabled"],
            scheme: "cowork-artifact",
          },
          {
            privileges: ["standard", "secure", "allowServiceWorkers"],
            scheme: "vscode-webview",
          },
          { privileges: [], scheme: "app" },
          { privileges: [], scheme: "plain" },
        ],
        type: "register_schemes",
      },
    ]);
  });

  it("leaves a scheme the whole desk shares as it is, for YouTube Music", () => {
    const { register, sent } = setUp();

    register([
      { privileges: { standard: true }, scheme: "mailto" },
      { privileges: { secure: true }, scheme: "https" },
    ]);

    expect(sent).toEqual([]);
  });

  it("refuses a scheme the engine keeps for itself, registering none", () => {
    const { register, sent } = setUp();

    expect(() =>
      register([{ scheme: "app" }, { scheme: "chrome-extension" }]),
    ).toThrow("registers chrome-extension:, which Domicile's engine keeps");
    expect(sent).toEqual([]);
  });
});
