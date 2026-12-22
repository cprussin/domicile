# @domicile-desktop/launch

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 8afa27f: An Electron app the engine can't run doesn't open, instead of running on its own Electron: `domicile open --electron` shows a notification saying why. A host that fails or crashes shows one too.

### Patch Changes

- 9ef2415: `domicile trace --category <c>` records another trace category too; the overview benchmark records style invalidations.
- 0f3235c: `domicile help` names `DOMICILE_SOCK`, the variable that reaches the desktop, and says what `open --electron`, `exec --agent`, `hold-window`, `list-windows` and `type` do.
- da57dcd: A screenshot canceled from a key binding, and a computer without Wi-Fi Direct, no longer log errors.
- 575c862: `domicile send-shell` gives a busy shell 5 seconds to run a command, not 1, before calling it failed: on a loaded machine the shell ran commands late and the terminal said they failed.
- 89f0f95: The engine cuts the shell's background out from under windows instead of
  drawing it whole beneath them, so a window's update costs less GPU time.
- de7ae7b: `domicile logs` and `domicile export-logs` read the journal's `domicile-miracast` and `domicile-cli` lines too.
- 4f6c99c: The engine no longer starts Chromium's on-device model service a few minutes
  in, which kept about 100 MB for models the engine never runs.
- 0bbad2a: Nushell completion takes its input as `place`, so nushell 0.116 and later load it without a deprecation warning. It needs nushell 0.116 or later.
- c66265c: `domicile logs` at `debug` shows Domicile's own debug lines, not every Chromium file's, and `domicile screenshot` run by a binding no longer logs that it copied the screenshot.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 0f3235c: An engine or compositor that exits or stalls while replacing one that crashed is stopped and replaced in turn, under the part still running. Its exit no longer fails every later attempt, which ended the whole desktop.
- 0f3235c: `domicile-open-url`, the desktop's `BROWSER`, says why and exits with an error when the desktop refuses an address, instead of exiting 0.
- 8fa0909: A headless desk's injected pointer lands where the display layout puts it, so a click reaches the right screen when a profile places or scales virtual monitors.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 61a894f: `domicile` writes each relayed line, newline included, in one write, so a compositor line no longer lands inside an engine line on a shared terminal or log.
- 1db9fa0: `domicile inhibit-idle` ends its command with SIGTERM when it's killed, instead of leaving the command running.
