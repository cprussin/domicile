// A screen for a test's `FakeDesktop`.

import type { Display } from "@domicile-desktop/sdk/desktop/displays";

import type { Screen } from "./floating";

export const fakeScreen = (box: Partial<Screen> = {}): Display => ({
  adaptiveSync: "unsupported",
  hdr: "unsupported",
  height: 900,
  modeHeight: 0,
  modeWidth: 0,
  name: "A",
  peakLuminance: 0,
  refreshMhz: 0,
  scale: 1,
  sdrWhite: 0,
  transform: "normal",
  width: 1440,
  x: 0,
  y: 0,
  ...box,
});
