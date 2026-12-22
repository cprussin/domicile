# @domicile-desktop/manganese-portal-dialog

## 1.0.0

### Major Changes

- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.

### Minor Changes

- 7867395: Screen Record records a microphone: the default one or one by name, mixed into the sound or on its own track, picked in "Record your screen" and remembered for the next recording.
- 9032149: `useWindowPreview` is exported, so a shell can draw a window that is not on
  screen, as manganese's tab cards do.
- c7b527c: A shell chooses its portal dialogs. `PortalDialogs` takes `dialogs`, a
  component per `PortalKind` typed by `PortalDialogProps<K>` from
  `@domicile-desktop/manganese-portal-dialog/portal-dialog-props`, and draws
  manganese's for the kinds left out. Each dialog package exports its dialog in
  that shape (`AccessPortalDialog`, `ScreenCastPortalDialog`, …).
  `usePortalRequests(domicile)` in `@domicile-desktop/sdk-react/portals` takes the
  desktop and lists the open requests, each with its own `answer`; it is empty
  before the first push. `DialogDesktop` moved from
  `@domicile-desktop/manganese-portal-dialogs` to `portal-dialog-props`.
- 8fa0909: A screenshot can be marked up before it's saved or copied: pen, highlighter,
  arrows, boxes, circles, text and hiding (a solid box). **Mark up** in the picker draws on the
  pick; **Select on screen** shows the tools beside the area. The shell answers
  `PortalAnswer.ScreenshotMarkedUp(png, copy)` with the picture it drew.
  `ToggleGroup` picks one of a few options. `RegionPicker` takes `markup`, a
  layer drawn in the area and tools beside it.

### Patch Changes

- 0f3235c: A browser window that closes while the share or screenshot picker is up is no longer picked, and never changes which window is shared or saved.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- dd97531: An area dragged on a source picker's preview ends when the pointer is let go past the preview's edge, and stops at that edge.
- d529513: Colors, sizes and strokes come from the preset's tokens in place of inline
  values, so a theme that changes a token changes them. Near-duplicate fills are
  unified on one token, so some shift slightly:
  
  - Bar items that are on use `fillOverPhotoOn`, and the current workspace's
    number `onPhotoInverse`.
  - Hover, selected and resting fills use `fillSubtle` (5%), `fill` (8%),
    `fillSelected` (10%) and `fillHover` (14%), drawn from the element's own text
    color.
  - The lock screen's pane uses `glass`, `glassEdge` and `glassSheen`, so it is
    lighter in the light theme.
  - Focus rings in the page dialogs and the profile chip are the preset's.
- Updated dependencies [90e1c93]
- Updated dependencies [8fa0909]
- Updated dependencies [cc0a855]
- Updated dependencies [8635664]
- Updated dependencies [395b9ed]
- Updated dependencies [83d6c24]
- Updated dependencies [99a0851]
- Updated dependencies [c0d8052]
- Updated dependencies [2243710]
- Updated dependencies [0f3235c]
- Updated dependencies [3838b39]
- Updated dependencies [6f8fea2]
- Updated dependencies [8de878a]
- Updated dependencies [e1b32d7]
- Updated dependencies [2a2328a]
- Updated dependencies [3415e55]
- Updated dependencies [0034f1d]
- Updated dependencies [0317ce5]
- Updated dependencies [abaae39]
- Updated dependencies [4521f7e]
- Updated dependencies [a600e5f]
- Updated dependencies [9045d2a]
- Updated dependencies [bf2bb87]
- Updated dependencies [836230d]
- Updated dependencies [2285afe]
- Updated dependencies [8231489]
- Updated dependencies [3cc9d3d]
- Updated dependencies [ebfa98f]
- Updated dependencies [b9abd20]
- Updated dependencies [6980188]
- Updated dependencies [e8f1f41]
- Updated dependencies [e33f628]
- Updated dependencies [343876f]
- Updated dependencies [0e17f91]
- Updated dependencies [330a48e]
- Updated dependencies [f9a241c]
- Updated dependencies [4809bee]
- Updated dependencies [96b06ae]
- Updated dependencies [0f3235c]
- Updated dependencies [c9c4826]
- Updated dependencies [79d8d48]
- Updated dependencies [87eba5d]
- Updated dependencies [2c43780]
- Updated dependencies [aecbd9d]
- Updated dependencies [7867395]
- Updated dependencies [ec55770]
- Updated dependencies [56c09d7]
- Updated dependencies [3e5a295]
- Updated dependencies [cc64389]
- Updated dependencies [c8a08d4]
- Updated dependencies [71aa7cc]
- Updated dependencies [cb357cb]
- Updated dependencies [2759ed8]
- Updated dependencies [1726356]
- Updated dependencies [aaea8da]
- Updated dependencies [a64fb76]
- Updated dependencies [50b429c]
- Updated dependencies [fc566f5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [9e97085]
- Updated dependencies [88a71a0]
- Updated dependencies [ee26dd2]
- Updated dependencies [02e8509]
- Updated dependencies [d529513]
- Updated dependencies [b166eff]
- Updated dependencies [be671b8]
- Updated dependencies [432551b]
- Updated dependencies [8fa0909]
- Updated dependencies [dd18fa8]
- Updated dependencies [8fa0909]
- Updated dependencies [c8a08d4]
- Updated dependencies [7e55522]
- Updated dependencies [28da570]
- Updated dependencies [962d6ae]
- Updated dependencies [8fa0909]
- Updated dependencies [55d3d53]
- Updated dependencies [525150c]
- Updated dependencies [bd6ceb4]
- Updated dependencies [a584760]
- Updated dependencies [fb2d9c3]
- Updated dependencies [b61deb5]
- Updated dependencies [28da570]
- Updated dependencies [db55f37]
- Updated dependencies [40a7dab]
- Updated dependencies [082ddd7]
- Updated dependencies [4521f7e]
- Updated dependencies [90e1c93]
- Updated dependencies [0966517]
- Updated dependencies [4d479d1]
- Updated dependencies [8fa0909]
- Updated dependencies [c62c1b2]
- Updated dependencies [e8f1f41]
- Updated dependencies [d9a6e1e]
- Updated dependencies [59fc4d9]
- Updated dependencies [1fce39d]
- Updated dependencies [6dd0c95]
- Updated dependencies [e011b27]
- Updated dependencies [12b97e0]
- Updated dependencies [dc1279f]
- Updated dependencies [68fe399]
- Updated dependencies [34f4903]
- Updated dependencies [a5ed5c5]
- Updated dependencies [44f5935]
- Updated dependencies [8ab0523]
- Updated dependencies [91fdd54]
- Updated dependencies [86b0209]
- Updated dependencies [00a880a]
- Updated dependencies [c76af17]
- Updated dependencies [78733ca]
- Updated dependencies [24f66a6]
- Updated dependencies [bf4e447]
- Updated dependencies [089b085]
- Updated dependencies [9032149]
- Updated dependencies [8fa0909]
- Updated dependencies [75e8028]
- Updated dependencies [0bf1cdc]
- Updated dependencies [786360e]
- Updated dependencies [c0ef8aa]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d984e8c]
- Updated dependencies [6dd0c95]
- Updated dependencies [9c59e57]
- Updated dependencies [c7b527c]
- Updated dependencies [27db304]
- Updated dependencies [7839ab1]
  - @domicile-desktop/sdk@4.0.0
  - @domicile-desktop/sdk-component-library@3.0.0
