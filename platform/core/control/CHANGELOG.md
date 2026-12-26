# @domicile-desktop/control

## 0.1.0

### Minor Changes

- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.

### Patch Changes

- b204582: Ctrl-C in `domicile dev` while the engine restarts waits for it, and goes back to the shell it replaced. The password prompt on a console checks with the config the lock screen used, whatever the file says since. `--help` after a value shows help in `trace`, `screenshot --fit` and `open`. A config with a syntax mistake is named when `domicile` starts with no shell given.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
