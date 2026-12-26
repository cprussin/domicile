# @domicile-desktop/app-host

## 0.1.0

### Minor Changes

- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 2f57127: Settings › Keyboard lists every shortcut on the desktop: the shell's in every mode with what each does, extensions' commands and the ones apps bind through the GlobalShortcuts portal. Search by words or keys. Keys two things want are flagged on both.
- 014cd90: History imports the history of Chrome, Chromium, Brave, Edge and Vivaldi profiles, and can take it out again.
- 014cd90: Change the keys of an extension's commands, or clear them, in Settings › Extensions or with the config's `extensions.settings.<id>.commands`: keys by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. Keys the desktop or another command holds are refused, and the command says who has them.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.

### Patch Changes

- afb40ed: A setting changed on a full disk leaves the config as it was instead of emptying it.
- d529513: A `theme` option overrides a shell's Panda tokens at run time:
  `option.theme` in the SDK, `applyThemeOverrides` in the component library,
  and `runManganese({ theme })` and `shell_options.theme` in manganese. The host
  checks `theme` values the Settings app writes, and the Settings app shows a
  `theme` option as set in the config file.
- 564c964: History keeps answering while an import runs, offers to remove imported visits after an import that failed partway or whose browser is gone, keeps its list of sites while every site loads again, and removes any number of rows at once.
- 8393b21: Settings opens on a config module that did not evaluate, and says it has a mistake.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 5dc7ecf: Settings creates the config file when there is none, instead of refusing the first change.
- 564c964: Settings' Profiles and Extensions pages, and every page over a module config, show a change once the desktop has taken it up. Pointer themes in `~/.icons` are listed.
- be7ab87: Settings keeps your changes on a desktop with no config file: the first one creates it.
- afb40ed: Settings shows a config edited while the desktop was locked once it unlocks. Its next change wrote the older config over the edit.
- f485600: History keeps answering while it clears browsing data.
- f07fb2d: Settings no longer loads a built shell, such as Manganese's 7 MB bundle, on every change. It took seconds and hundreds of MB.
- 2a89fb2: Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
