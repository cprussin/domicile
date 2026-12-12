# @domicile-desktop/app-host

## 0.0.1

### Patch Changes

- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- d529513: A `theme` option overrides a shell's Panda tokens at run time:
  `option.theme` in the SDK, `applyThemeOverrides` in the component library,
  and `runManganese({ theme })` and `shell_options.theme` in manganese. The host
  checks `theme` values the Settings app writes, and the Settings app shows a
  `theme` option as set in the config file.
