# @domicile-desktop/benchmarks

## 0.0.1

### Patch Changes

- 45cce96: Every memory sample splits PSS into anonymous, file-backed and shared memory and records part of `/proc/meminfo`, and the summary tables the session's PSS less its file-backed part, so the session and whole-VM memory tables can be reconciled: session PSS charges each desktop for the program code it maps, which the whole-VM tables leave out as reclaimable.
- cae4226: The summary lists each desktop's workloads as apps are added: rest, web, chat-and-web, chat-web-and-editor.
- 9a48359: Threads count exited children and interrupts, label Chromium process types, and show in the summary.
- 9ef2415: `domicile trace --category <c>` records another trace category too; the overview benchmark records style invalidations.
- 45cce96: Every desktop runs with the same features on rather than each on its own defaults: every clock ticks once a minute (Domicile's shows no seconds, sway's bar prints the minute), Domicile's wallpaper stays still, Hyprland gets waybar (workspaces, tray, clock) and sway and Hyprland get mako, no desktop indexes the home directory, every desktop has the same default font families, Plasma runs without fwupd, Discover's notifier, KDE PIM or geoclue, GNOME without its online accounts, modem, Bluetooth, color, Thunderbolt, location and sharing services, and Domicile's VM gets the PipeWire and other services NixOS gives every other desktop.
- 0f754c6: Slack starts with no link on every desktop and is timed to its first-run screen (the measure `slackLaunchSeconds` is now `slackFirstScreenSeconds`, so earlier chat-workload runs no longer summarize, and earlier runs of any workload aren't publishable, having no kernel recorded); the sign-in link goes to the running app afterward, untimed, and the browser starts 30 s after the signed-in client loads. Launch retries, and the summary's list of them, are gone. The VMs run the newest kernel, whose virtio-gpu times vblank events at the output's refresh, so every desktop's compositor is paced by the same clock; each run records its kernel, and the summary refuses an old, mixed or unrecorded one.
- bd465b5: A crux night waits for Syncthing and Immich to stop, as for the cameras, and each run records which of them ran in a stretch (`pausedRunning`); one running makes the night not one to publish.
- 2e29d5f: A crux night waiting for crux's timed jobs, paused services or pool work names what it waits on.
