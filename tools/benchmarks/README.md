# @domicile-desktop/benchmarks

Measures Domicile's memory and CPU against other Wayland desktops, each in an
identical NixOS VM.

```sh
nix build .#benchmarks.drivers.sway -o driver
nix run .#benchmarks.run -- sway ./driver results 3
bun tools/benchmarks/src/main.ts results
```

`benchmarks.yml` runs every desktop on GitHub's runners when started by hand,
or with `host: crux` one at a time on crux's GPU (see below), holding both of
crux's runners so no other CI shares the machine.

## Desktops

`console` (no desktop, the VM's own cost), `domicile` (manganese), `sway`,
`hyprland`, `gnome` and `plasma`, each as its NixOS module sets it up. First-run
screens (GNOME's tour, Plasma's welcome, Hyprland's welcome app and its
warning bar, by giving it its own example config) are left out. GNOME and Plasma never
dim, blank or lock the idle screen, as the others don't. Otherwise each
desktop runs on its defaults: manganese's clock shows seconds, as sway's
default bar does.

## Workloads

- **rest**: the desktop alone.
- **chat-and-web**: Slack signed in, and a browser on three pages.
- **chat-web-and-editor**: the same, plus VSCodium on a project.
- **overview** (only on `domicile-overview`, a GPU driver for crux:
  `desktops: ["domicile-overview"]`): six local pages on workspaces 1–3, then a
  `domicile trace` while the overview opens and closes four times, its first
  opening included. Writes `overview.pftrace`, `shell.cpuprofile` (the
  shell's JS over the first two opens), a screenshot of the overview
  and `<run>.overview.json` with each action's time. Measures nothing, so
  the workflow's summary job fails on such a run.

On Domicile, the pages are browser windows of its engine, and Slack and
VSCodium run on the engine through `electron-host`. Elsewhere, Chromium,
Slack's Electron and VSCodium's Electron run on their own.

Every app is on screen at once. Elsewhere the browser is one window with the
pages as its tabs, beside Slack and the editor. The browser shows the same page
on every desktop, a still one (Hacker News), and the run fails if it doesn't:
a page that animates, such as Wikipedia's pulsing dot, redraws every frame.
The log lists each page's visibility and running animations before the
window. Manganese opens each window as
a tab of the focused group, so the run moves the first page and the editor out
of their groups (`split h`): Slack, the browser's pages (as tabs) and the
editor side by side. The log prints the resulting `get-tree`.

## A run

- A fresh boot per run: 4 cores, 8 GiB, a 2D `virtio-gpu` card at 1920x1080,
  so every desktop renders on the CPU.
- The desktop settles for 2 minutes, the apps start, then settle 2 more.
- Every 10 seconds for 5 minutes the VM records memory in use
  (`MemTotal - MemAvailable`), the PSS of every process and of the user's,
  CPU ticks and the load average. Over the same window it records each
  thread's CPU, so a run's `threads` names the 25 busiest (program,
  Chromium's process type, thread) as a percentage of one core. Each
  process's exited children (`(exited children)`) and the kernel's interrupts
  (`(kernel)/irq`, `(kernel)/softirq`) count too, so a program run every few
  seconds still shows. The summary tables each run's 15 busiest.
- The apps load live pages, so the network adds variance.
- Memory's peak and its growth from the window's first sample to its last,
  beside its median.
- A screenshot before and after the window, taken in the session with the
  desktop's own tool (`domicile screenshot`, `grim`, Spectacle, GNOME Shell's
  D-Bus call), lands in the run's output directory. Under virgl QEMU's
  `screendump` has no surface to read. GNOME runs an extension that turns on
  the Shell's unsafe mode, which lets the run take screenshots, start apps
  with an activation token as Shell's own launcher does (mutter doesn't focus
  a window without one), and give the browser the keyboard.

Each run also takes measures once (`measures`, titled in `src/summary.ts`):

- **Launch times**, from the VM's clock as the app's command starts
  (`bench-stamp`, after any step of the desktop's own before it, such as
  GNOME's activation token) to a time the page reads off its own clock, so
  how often the run looks doesn't count: Slack to its signed-in client page's
  load event, the browser to Hacker News's first paint and to every page's
  load event, the editor to VSCodium's own `code/didStartWorkbench` mark (its
  workbench laid out and restored).
- **Smoothness and input lag** (chat-and-web, before the window): on the
  browser page that shows with the keyboard, a box animates for 10 seconds;
  the frame rate and frames over 25 ms (per 10 s) come from its
  `requestAnimationFrame` times. Then QEMU presses Shift 20 times, and each
  is timed from the kernel's stamp, read with `evtest`, to the end of the
  page's next frame callback after it answered: the median and 95th
  percentile. Compositing and scanout after that callback aren't in it. The
  run fails unless the kernel saw all 20 presses and the page at least 15,
  and records how many it saw (`keysAnswered`). Not
  from the event's own stamp: Chromium on Wayland stamps a key when its
  compositor hands it over, Domicile's engine with the kernel's stamp. GNOME has no key lag: QEMU's key
  presses never reach the page there, though Shell and the page both say it
  has the keyboard.
- **Installed size** (rest): `du` of the VM's Nix store: the desktop, the
  benchmark's own tools (the same on every VM), and the apps. Elsewhere those
  are stock Chromium, Slack and VSCodium. Domicile's store holds Slack and
  VSCodium without the Electron they bundle (`lib.withoutElectron`) and no
  Chromium, since its engine is the browser and runs both apps: a Domicile
  user who installs `pkgs.slack` as it is gets Slack's Electron too.
- **Biggest programs**: the 12 holding the most memory (PSS) in each
  desktop and workload's median run, Chromium's processes by type (and a
  utility process by its service), bun's by the script they run.
- **GPU busy** (on a GPU): QEMU's share of the card each second over the
  window, averaged, from crux's `gpu-usage` service (see below).

`src/main.ts` reports the median run of each and its range. A group with
fewer runs than the others says so in each cell, and every retry a run made
(Slack's sign-in link given a second time) is listed. Each run's JSON also
records the VM's CPU model, when it finished, each app's page size
(`viewports`) and the outputs' modes and refresh rates (`outputs`). Power
needs real hardware, not a VM.

## What differs, and why

Every desktop does the same work with the same apps, flags, pages and VM.
What still differs, and which way it leans:

- **Domicile's engine is already running** when an app starts, so its launch
  times are a window opening in a running engine, against a cold Chromium or
  Electron start elsewhere. That is the design being measured, but the
  launch tables say so. Against Domicile: it opens each page with its own
  `domicile open` and splits the first beside Slack before opening the rest,
  and it opens Hacker News last.
- **Browser protections are off on Domicile** (its `browser` config in
  `desktops.nix`): no ad, tracker or cookie-banner lists fetched or applied,
  no device-detail farbling, no third-party cookie blocking, no Global
  Privacy Control and no link cleaning, so its pages load what stock
  Chromium's load. Popup blocking and WebRTC's hidden local IPs stay, as
  Chromium has both. What stays different: the engine never makes Google's
  background requests at start (component updates, network time, search
  preconnect), which Chromium makes.
- **The on-device model service** never starts on any desktop's browser:
  Domicile's engine and the other desktops' Chromium both get
  `--optimization-guide-performance-class=8`. Without it, Chromium starts
  the service about 3 minutes in, inside the measured window. Slack and
  VSCodium's Electron have no such service.
- **Versions**: Domicile's engine is its own Chromium fork, on a newer
  Chromium than nixpkgs' (see `platform/core/engine/CHROMIUM_VERSION`), and
  Slack and VSCodium run on it, while elsewhere they run on the Electron
  they bundle.
- **Realtime scheduling**: Domicile's frame threads run at realtime
  priority through its `domicile` group, which its NixOS module sets up and
  the benchmark's user is in. The other desktops have no such setting.
- **Layout**: sway and manganese tile the three apps side by side;
  Hyprland's default dwindle layout splits unevenly; GNOME and Plasma open
  windows at the apps' own sizes, which may overlap. The run fails if any
  app's page is hidden, and records each page's size, but a page covered by
  another window still reports itself visible.
- **The sampler** reads every process's memory every 10 seconds, inside the
  window: a desktop with more processes pays a little more CPU for it.
- **Order and network**: on crux the desktops run one after another through
  the night, loading live sites, so network conditions can differ between
  desktops. On GitHub each desktop runs on its own runner: compare only runs
  whose `cpu` matches.
- **Software rendering** (GitHub): sway draws with pixman, Domicile's engine
  with `--disable-gpu`, the others with whatever Mesa falls back to. No
  real user runs this path; crux's GPU runs are the ones to read.
- **Plasma's KWallet** is off, so it never asks for a password the run
  can't type. GNOME's Tracker and Evolution Data Server and Plasma's Baloo
  run as their defaults have them.

## On a GPU

`benchmarks.gpuDrivers` give the VM a 3D card (`virtio-vga-gl`) that virgl
draws on the host's GPU, so the desktops and apps render as they would on real
hardware, give or take virgl's translation of their GL calls. `bin/run.sh`
takes the host card's render node in `BENCH_RENDER_NODE`. Beside each sample
the host also reads QEMU's CPU ticks and its share of an NVIDIA card's time and
memory, and each run logs the guest's GL renderer
and the engines' GPU flags as proof of what drew.

The card's share comes from `/run/gpu-usage/units.json`, which a service on
crux writes (cprussin/dotfiles: `config/machines/crux/gpu-usage.nix`): crux's
runners have a PID namespace of their own, so `nvidia-smi pmon` inside a job
lists no process. The service samples pmon in the host's namespace and keeps
running totals per runner unit, and the job reads its own unit's at each end
of the window.

## Slack

`bin/slack-magic-link.py` takes the test workspace's subdomain in
`BENCH_SLACK_WORKSPACE` and a signed-in browser's `d` cookie in
`BENCH_SLACK_COOKIE`, then fetches the one-time `slack://` link that signs the
desktop app in. A password sign-in from a fresh machine asks for an emailed
code, so the cookie stands in for it. The cookie expires: when the run says
it "isn't a signed-in session", sign in to the workspace in a browser and
set the secret to its new `d` cookie. On failure it prints the page's text
and saves a screenshot to `BENCH_SLACK_DEBUG`, never its HTML, which holds the
session's tokens.
