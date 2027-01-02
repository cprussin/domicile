/** The strip under the desktop that the tour has to itself, in pixels. */
export const TOUR_ROOM = 52;

/**
 * The pretend desktop's one screen: the browser window, as it is now, less the
 * tour's strip, so no window is under it.
 */
export const fakeScreen = () => ({
  adaptiveSync: "unsupported" as const,
  hdr: "unsupported" as const,
  height: window.innerHeight - TOUR_ROOM,
  modeHeight: window.innerHeight - TOUR_ROOM,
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
