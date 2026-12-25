import { describe, expect, it } from "bun:test";

import { uiLocale } from "./ui-locale.ts";

describe(uiLocale, () => {
  it.each([
    ["en-US", "en-US"],
    ["pt-BR", "pt-BR"],
    ["fr-FR", "fr"],
    ["en", "en-US"],
    ["en-AU", "en-GB"],
    ["en-PH", "en-US"],
    ["es-ES", "es"],
    ["es-MX", "es-419"],
    ["pt-AO", "pt-PT"],
    ["zh-HK", "zh-TW"],
    ["zh-SG", "zh-CN"],
    ["no-NO", "nb"],
    ["eo", "en-US"],
  ])("maps %s to %s, as Chromium does", (system, ui) => {
    expect(uiLocale(system)).toBe(ui);
  });
});
