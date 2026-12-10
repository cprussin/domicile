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
screens (GNOME's tour, Plasma's welcome) are left out. GNOME and Plasma never
dim, blank or lock the idle screen, as the others don't. manganese's clock
shows minutes only and its wallpaper stays put (`shell_options`), so it
doesn't redraw every second or minute at rest.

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
pages as its tabs, beside Slack and the editor. Manganese opens each window as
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

- **Launch times**: Slack from its start to its signed-in client page, the
  browser to every page's `document.readyState` complete, the editor to its
  workbench drawn, read over DevTools every second.
- **Smoothness and input lag** (chat-and-web, before the window): on the
  browser page that shows with the keyboard, a box animates for 10 seconds;
  the frame rate and frames over 25 ms (per 10 s) come from its
  `requestAnimationFrame` times. Then QEMU presses Shift 20 times, and the
  page times each from the event's stamp to the frame after it painted its
  answer: the median and 95th percentile. GNOME has no key lag: QEMU's key
  presses never reach the page there, though Shell and the page both say it
  has the keyboard.
- **Installed size** (rest): `du` of the VM's Nix store, which holds the
  desktop and the same apps on every desktop.
- **GPU busy** (on a GPU): QEMU's share of the card each second over the
  window, averaged, from crux's `gpu-usage` service (see below).

`src/main.ts` reports the median run of each and its range. Power needs real
hardware, not a VM: see [Power on hardware](#power-on-hardware).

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

## Power on hardware

`src/power-main.ts` samples the running desktop on an Intel laptop or desktop
with an i915 GPU, and prints one capture as JSON:

```sh
sudo "$(command -v bun)" tools/benchmarks/src/power-main.ts two-terminals 30 5 > two-terminals.capture.json
```

The arguments are a label, the seconds to sample (30) and the seconds per
interval (5). It runs as root: only root reads RAPL's `energy_uj` and other
users' fdinfo. It starts nothing, moves no window and reads only `/proc` and
`/sys`.

A capture holds, per interval and as the median and range of the intervals:

- **`renderPercent`**: per program, the share of the interval the i915
  render engine ran that program's DRM clients (`drm-engine-render` in
  `/proc/<pid>/fdinfo`). A program is named by its executable's path
  (`/proc/<pid>/exe`). Domicile's engine draws in its GPU process, whose row
  is the `chrome` binary in the engine's directory, apart from a native
  Chrome's; a terminal such as kitty has a row of its own. A client counts
  once however many descriptors hold it, and is named for every program that
  holds it, joined by ` + `: logind keeps the card it opens for a tty
  session, so that client's row starts with logind's path.
- **`watts`**: RAPL processor-package power, every package summed. It leaves
  out the panel, the memory and the rest of the machine, so it is not wall
  power.
- **`cpuPercent`**: the share of every core's time (100 is all cores busy).
- **`collectorCpuMs`**: CPU the sampler itself spent from its first reading
  on, leaving out its start-up scan of every process's fdinfo.
- **`sensors`**: at each reading, each fan's speed (`fansRpm`) and each
  temperature in degrees Celsius (`temperaturesC`) that hwmon reports
  (`/sys/class/hwmon/*/fan*_input` and `temp*_input`), keyed by the chip's
  `name` and the input's label, such as `thinkpad fan1` or
  `coretemp Package id 0`. The summary holds each one's median and range.
  An input the driver will not read at that moment is left out.
- **`context`**: what the capture ran under, read once at the start: the
  kernel release, the ACPI platform profile
  (`/sys/firmware/acpi/platform_profile`), the first CPU's energy-performance
  preference, and each power supply's type, status, charge and whether it
  is plugged in (`/sys/class/power_supply`). A file the machine does not
  have is left out.

It records executable paths, never titles, command lines or URLs.

Limits:

- i915 only: amdgpu and xe name their engines differently. With two i915
  GPUs, a program's share adds both render engines.
- It watches the DRM clients open when it starts. One that closes during the
  capture fails it; one that opens is not counted.
- It records no Domicile or engine version and no layout. Note them beside
  the capture.
- It reads hwmon's fans and temperatures as the drivers name them: two chips
  with one `name` and one label share a key, and the later one wins.

To compare releases on light terminal work:

- Captures: terminals that stay still; one character changing about ten times
  a second in a terminal on the internal display; the same on the external
  display; then both. Cursor blink off, terminals opaque. The changing
  character:

  ```sh
  while :; do printf '\r|'; sleep 0.1; printf '\r-'; sleep 0.1; done
  ```

- Keep window geometry, scale, engine build and power profile the same for
  every capture, and let the desktop settle before each.
- Take the captures in order, then again in reverse: fan and temperature lag
  behind the work.
- Compare each capture's `watts` and `renderPercent` with the still
  terminals'. The loop stands for light terminal output, not for any app's UI.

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
