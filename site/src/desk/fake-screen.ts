/** The pretend desktop's one screen: the browser window, as it is now. */
export const fakeScreen = () => ({
  adaptiveSync: "unsupported" as const,
  hdr: "unsupported" as const,
  height: window.innerHeight,
  modeHeight: window.innerHeight,
  modeWidth: window.innerWidth,
  name: "domicile-desktop.com",
  peakLuminance: 0,
  refreshMhz: 60_000,
  scale: 1,
  sdrWhite: 0,
  transform: "normal" as const,
  width: window.innerWidth,
  x: 0,
  y: 0,
});
