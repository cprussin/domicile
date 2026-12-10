// The reproduction from #2226, `minimal-filter-shell.js` in the gist its
// thread links, with what the check in
// docs/HARDWARE-CHECKS.md#input-latency-under-backdrop-filters adds:
//
// - it takes the keyboard from any window, so typed keys reach the box;
// - it logs one `backdrop-filter input:` line per key and measure, without
//   the key, which lib-backdrop-filter-input.sh summarizes;
// - Space clears the box and Tab turns every backdrop filter off or on and
//   clears the box. Neither is timed.
//
// `Shell`'s body above `timeKeys` is the original's, formatted.

// EventTiming's lowest threshold. A key answered sooner has no entry.
const EVENT_THRESHOLD_MS = 16;

// How far a key's `timeStamp` and its EventTiming entry's `startTime` may be
// apart, as the issue's retest paired them.
const PAIRING_MS = 2;

// The retest's filters-off control.
const FILTERS_OFF =
  "*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}";

export const Shell = (root, desktop) => {
  const style = document.createElement("style");
  style.textContent = `
    html,body { margin:0; background:#000; color:#eee; font:16px monospace; }
    [data-backdrop] { position:fixed; inset:0; backdrop-filter:blur(10px) saturate(1.4); background:rgba(0,0,0,.2); }
    [role=dialog] { position:fixed; left:50%; top:50%; transform:translate(-50%,-50%); box-sizing:border-box; width:min(1280px,92vw); height:596px; padding:20px; border:1px solid #444; background:rgba(30,30,30,.75); backdrop-filter:blur(20px) saturate(1.8); }
    input { box-sizing:border-box; width:100%; padding:12px; color:#eee; background:#222; border:1px solid #666; font:inherit; }
    [role=listbox] { margin-top:16px; }
    [role=option] { padding:8px; border:1px solid transparent; }
    [aria-selected=true] { border-color:#aaa; background:rgba(255,255,255,.12); }
  `;
  document.head.append(style);
  const backdrop = document.createElement("div");
  backdrop.dataset.backdrop = "";
  backdrop.dataset.surface = "glass";
  const dialog = document.createElement("div");
  dialog.role = "dialog";
  dialog.dataset.surface = "glass";
  dialog.setAttribute("aria-label", "Filter performance reproduction");
  const input = document.createElement("input");
  input.placeholder = "Type kitty or chrome";
  input.setAttribute("aria-label", "Application search");
  const list = document.createElement("div");
  list.role = "listbox";
  const apps = [
    "Files",
    "Free AI assistants",
    "Google Chrome",
    "History",
    "Image Viewer",
    "kitty",
    "Logout",
    "NixOS Manual",
    "Passwords and Keys",
    "Qt V4L2 test Utility",
    "Qt V4L2 video capture utility",
    "Reboot",
    "Screen Record",
    "Screenshot",
    "Settings",
    "Shutdown",
    "Text Editor",
    "Volume Control",
  ];
  const draw = () => {
    list.replaceChildren();
    const matches = apps.filter((name) =>
      name.toLowerCase().includes(input.value.toLowerCase()),
    );
    for (const [index, name] of matches.entries()) {
      const row = document.createElement("div");
      row.role = "option";
      row.textContent = name;
      row.setAttribute("aria-selected", String(index === 0));
      row.addEventListener("pointerenter", () => {
        for (const previous of list.children) {
          previous.setAttribute("aria-selected", "false");
        }
        row.setAttribute("aria-selected", "true");
      });
      list.append(row);
    }
  };
  input.addEventListener("input", draw);
  dialog.append(input, list);
  root.append(backdrop, dialog);
  draw();
  timeKeys(input, draw);
  // Without this, a window that holds the keyboard takes the typed keys.
  desktop.windows.focusShell();
  input.focus();
};

/**
 * Logs each key typed into `input`, timed two ways, under the filters it was
 * pressed under. Space and Tab clear the box and redraw it with `draw`.
 */
const timeKeys = (input, draw) => {
  const off = document.createElement("style");
  off.textContent = FILTERS_OFF;
  const filters = () => (off.isConnected ? "off" : "on");

  // Every key pressed and not yet paired with an EventTiming entry, with the
  // filters it was pressed under, or `untimed` for Space and Tab.
  const pressed = [];

  input.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "Tab") {
      event.preventDefault();
      pressed.push({ at: event.timeStamp, under: "untimed" });
      if (event.key === "Tab") {
        toggle(off);
        log(`filters turned ${filters()}`);
      }
      input.value = "";
      draw();
    } else {
      const under = filters();
      pressed.push({ at: event.timeStamp, under });
      // The second frame callback runs once the frame with the key's answer
      // has been produced.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const ms = performance.now() - event.timeStamp;
          log(`filters ${under}, double rAF ${ms.toFixed(1)} ms`);
        });
      });
    }
  });

  new PerformanceObserver((observed) => {
    for (const entry of observed.getEntriesByName("keydown")) {
      const key = nearest(pressed, entry.startTime);
      if (key === undefined) {
        log(`unmatched keydown event ${entry.duration} ms`);
      } else {
        pressed.splice(pressed.indexOf(key), 1);
        if (key.under !== "untimed") {
          log(`filters ${key.under}, event ${entry.duration} ms`);
        }
      }
    }
  }).observe({ durationThreshold: EVENT_THRESHOLD_MS, type: "event" });
};

/** Turns the filters off when they are on, and on when they are off. */
const toggle = (off) => {
  if (off.isConnected) {
    off.remove();
  } else {
    document.head.append(off);
  }
};

/** The key pressed nearest `startTime`, within `PAIRING_MS`, if any. */
const nearest = (pressed, startTime) => {
  const distance = (key) => Math.abs(key.at - startTime);
  return pressed
    .filter((key) => distance(key) < PAIRING_MS)
    .sort((a, b) => distance(a) - distance(b))[0];
};

/** One line in the shell's log, at `debug`. */
const log = (line) => console.debug(`backdrop-filter input: ${line}`);
