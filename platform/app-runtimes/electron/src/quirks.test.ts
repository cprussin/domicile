import { describe, expect, it } from "bun:test";

import { quirksOf } from "./quirks.ts";

describe(quirksOf, () => {
  it("gives up on ChatGPT, as it refuses to start on anything but OpenAI's Owl", () => {
    expect(quirksOf("openai-codex-electron").unsupported).toBe(
      "needs OpenAI's own build of Electron, Owl, and refuses to start on any other",
    );
  });

  it("has no quirks for an app it doesn't list", () => {
    expect(quirksOf("element-desktop")).toEqual({});
  });
});
