# @domicile-desktop/test-support

## 0.0.3

### Patch Changes

- 737aee0: The sandbox finds a program on the startup PATH itself, skipping relative folders, from the file's own mode and `fs.constants` as they were at start, and the console spy for tests needs no handle on `console`, so neither hands a host object on. The Electron host's hand-offs of host power to the app (the `node:module` copy with `registerHooks`, `original-fs`, `process`'s members and its uncaught-error listeners) each live in `host-hand-offs.ts` and do nothing else, the sandbox reads the host's globals in `host-globals.ts` alone, the procedural cosmetic filters read the page's window as `window`, and test support adds `onElement` for a patched element method that hands on no `this`.
- 9032149: `restOn` takes how long to rest, for a tooltip that sets its own delay, as a
  manganese tab's card does. It still rests Base UI's 600 ms by default.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.

## 0.0.2

### Patch Changes

- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- d80e2f5: Popups stay inside their window. `PopupBoundary` keeps every tooltip, popover, menu and list inside it within its box; `Popover` and `Tooltip` take `spansWindows` to leave it. Each window and tab keeps its popups inside its frame, so a tab's tooltip no longer covers the windows beside it. `test-support/popup-layout` fakes the layout a popup is placed by.

## 0.0.1

### Patch Changes

- c705ff5: `loadEmittedStylesheet` removes its stylesheet once the enclosing file or `describe` has run. Test files share one document, so stylesheets left behind slowed every later file's style lookups until `BrowserWindow`'s context-menu tests timed out in CI. `BrowserWindow`'s tests load it only where they read a style.
