// A launcher-shaped shell that times keys under two backdrop filters, for the
// check in docs/HARDWARE-CHECKS.md#input-latency-under-backdrop-filters.
//
// Logs one `backdrop-filter input:` line per key and measure, which
// lib-backdrop-filter-input.sh summarizes. The lines leave out which key was
// pressed. Tab turns both filters off or on and clears the box.

const SCREEN_FILTER = "blur(10px) saturate(1.4)";
const POPUP_FILTER = "blur(20px) saturate(1.8)";

// EventTiming's lowest threshold. A key answered sooner has no entry.
const EVENT_THRESHOLD_MS = 16;

const APPS = [
  "Calculator",
  "Calendar",
  "Camera",
  "Characters",
  "Clocks",
  "Contacts",
  "Disks",
  "Document Viewer",
  "Files",
  "Firefox",
  "Image Viewer",
  "Kitty",
  "Maps",
  "Music",
  "Settings",
  "System Monitor",
  "Text Editor",
  "Weather",
];

/** One `<li>` per app name that contains the query, case ignored. */
const matching = (query) =>
  APPS.filter((name) =>
    name.toLowerCase().includes(query.toLowerCase()),
  ).map((name) => {
    const item = document.createElement("li");
    item.textContent = name;
    return item;
  });

/** A full-screen backdrop and a popup with a box that filters app names. */
export const Shell = (root) => {
  // Something behind the filters, so they have pixels to blur.
  document.body.style.cssText =
    "background: linear-gradient(135deg, #1d4e89, #f79256 50%, #7dcfb6); margin: 0";

  const screen = document.createElement("div");
  screen.style.cssText =
    "background: rgb(0 0 0 / 0.2); inset: 0; position: fixed";

  const popup = document.createElement("div");
  popup.style.cssText =
    "background: rgb(255 255 255 / 0.25); border-radius: 12px; color: white; font: 16px sans-serif; left: 50%; padding: 16px; position: fixed; top: 20%; translate: -50%; width: 640px";

  const box = document.createElement("input");
  box.style.cssText =
    "box-sizing: border-box; font: inherit; inline-size: 100%; padding: 8px";

  const list = document.createElement("ul");
  list.style.cssText = "list-style: none; margin: 8px 0 0; padding: 0";

  popup.append(box, list);
  root.append(screen, popup);

  let filters = "on";
  const applyFilters = () => {
    screen.style.backdropFilter = filters === "on" ? SCREEN_FILTER : "none";
    popup.style.backdropFilter = filters === "on" ? POPUP_FILTER : "none";
  };
  const show = () => list.replaceChildren(...matching(box.value));

  // The filters each key was pressed under, by the key's `timeStamp`, which
  // is its EventTiming entry's `startTime`.
  const pressedUnder = new Map();

  box.addEventListener("input", show);
  box.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      event.preventDefault();
      filters = filters === "on" ? "off" : "on";
      applyFilters();
      box.value = "";
      show();
      console.debug(`backdrop-filter input: filters turned ${filters}`);
      return;
    }
    const under = filters;
    pressedUnder.set(event.timeStamp, under);
    // The second frame callback runs once the frame with the key's answer
    // has been produced.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const ms = performance.now() - event.timeStamp;
        console.debug(
          `backdrop-filter input: filters ${under}, double rAF ${ms.toFixed(1)} ms`,
        );
      });
    });
  });

  new PerformanceObserver((observed) => {
    for (const entry of observed.getEntries()) {
      const under = pressedUnder.get(entry.startTime);
      if (entry.name === "keydown" && under !== undefined) {
        pressedUnder.delete(entry.startTime);
        console.debug(
          `backdrop-filter input: filters ${under}, event ${entry.duration} ms`,
        );
      }
    }
  }).observe({ durationThreshold: EVENT_THRESHOLD_MS, type: "event" });

  applyFilters();
  show();
  box.focus();
};
