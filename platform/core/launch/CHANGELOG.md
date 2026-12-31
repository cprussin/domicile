# @domicile-desktop/launch

## 0.1.0

### Minor Changes

- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 8afa27f: An Electron app the engine can't run doesn't open, instead of running on its own Electron: `domicile open --electron` shows a notification saying why. A host that fails or crashes shows one too.

### Patch Changes

- 4f6c99c: The engine no longer starts Chromium's on-device model service a few minutes
  in, which kept about 100 MB for models the engine never runs.
- 5a7ecfa: - Saving a config module no longer replaces the shell you put on with `domicile dev` or `domicile load-shell`.
  - A `domicile.ts` config with settings and no `Shell` starts on manganese, instead of on an error page.
- 2ff0756: When the engine or compositor freezes and Domicile restarts it, its core dump is no longer cut short if writing it takes over 5 seconds.
- d1310e7: Scanner and dictation start when Domicile runs from `nix run`.
- a97ccdb: The launcher keeps the lock's state through a compositor restart.
- 0bbad2a: Nushell completion takes its input as `place`, so nushell 0.116 and later load it without a deprecation warning. It needs nushell 0.116 or later.
- c250180: When the engine and the compositor both crash, a new desktop starts without first restarting each one several times. Closing the desktop while one of them restarts closes it. An engine that loses the graphics card after hours of use starts again even if the compositor had restarted in the last minute, instead of ending the session.
- 3768ae7: An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
- 829da5b: The control socket is only ever there with its final permissions, also when a desktop has no runtime directory and it's in the shared temp directory.
- e93fb15: A desktop that ends while locked asks for the password on the console it was started from.
- 7c6292d: `domicile` refuses a file that is not JavaScript or TypeScript, such as an HTML page or a packed package, before it starts the desktop.
- c250180: `domicile export-logs` works when a journal line is over 4096 bytes. A desktop whose log file is on a full disk keeps logging once there is room again.
- 9ef2415: `domicile trace --category <c>` records another trace category too; the overview benchmark records style invalidations.
- 1229b15: `domicile key` takes a chord as shells and `domicile list-bindings` write it, such as `Meta+Shift+Return`.
- 0f3235c: `domicile help` names `DOMICILE_SOCK`, the variable that reaches the desktop, and says what `open --electron`, `exec --agent`, `hold-window`, `list-windows` and `type` do.
- 89f0f95: The engine cuts the shell's background out from under windows instead of
  drawing it whole beneath them, so a window's update costs less GPU time.
- 4d137be: A system call the compositor can't read fails `InvalidInput` with why, where it
  never settled. Claiming links of a scheme that `domicile open` opens itself
  fails, where it heard nothing.
- 22ae676: `domicile screenshot --hide-private` writes its file once the picture is finished, and leaves none when it fails.
- de7ae7b: `domicile logs` and `domicile export-logs` read the journal's `domicile-miracast` and `domicile-cli` lines too.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- ed5af1b: `domicile screenshot --hide-private <file>` works without `--fit`, at the desktop's own size.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 0f3235c: `domicile-open-url`, the desktop's `BROWSER`, says why and exits with an error when the desktop refuses an address, instead of exiting 0.
- c66265c: `domicile logs` at `debug` shows Domicile's own debug lines, not every Chromium file's, and `domicile screenshot` run by a binding no longer logs that it copied the screenshot.
- 0f3235c: An engine or compositor that exits or stalls while replacing one that crashed is stopped and replaced in turn, under the part still running. Its exit no longer fails every later attempt, which ended the whole desktop.
- 8fa0909: A headless desk's injected pointer lands where the display layout puts it, so a click reaches the right screen when a profile places or scales virtual monitors.
- 298817d: When your own shell doesn't build at login, the notification says so first, names what is missing without the builder's stack, and says when yours loads again.
- b1d6ba3: More of Electron works in apps: the zoom, developer tools, spelling and About menu roles in any case, `loadFile`'s options, `loadURL`'s user agent, a window's `title` property, `setSSLConfig`, an app given as its own directory, and more kinds of PNG. An app told to stop with SIGTERM, SIGINT or SIGHUP quits, closing its windows first.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- c250180: `domicile` commands no longer wait for a shell that is loading. A shell loaded while the first one is still building stays, instead of being replaced once the build ends.
- a0b854a: A login whose config has a mistake starts on the last config that worked, or the defaults, and a notification says why. If the config module or its shell does not build, it starts on manganese. A config named with `--config` is still refused.
- 1db9fa0: `domicile inhibit-idle` ends its command with SIGTERM when it's killed, instead of leaving the command running.
- 2a89fb2: Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
- cac646a: Logging back in right after logging out no longer leaves the desktop without file dialogs, screen sharing and the apps you start at login.
- b204582: Ctrl-C in `domicile dev` while the engine restarts waits for it, and goes back to the shell it replaced. The password prompt on a console checks with the config the lock screen used, whatever the file says since. `--help` after a value shows help in `trace`, `screenshot --fit` and `open`. A config with a syntax mistake is named when `domicile` starts with no shell given.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- da57dcd: A screenshot canceled from a key binding, and a computer without Wi-Fi Direct, no longer log errors.
- 575c862: `domicile send-shell` gives a busy shell 5 seconds to run a command, not 1, before calling it failed: on a loaded machine the shell ran commands late and the terminal said they failed.
- ce3558a: The freeze and noise tests use nothing the security gate counts as native code
- 61a894f: `domicile` writes each relayed line, newline included, in one write, so a compositor line no longer lands inside an engine line on a shared terminal or log.
