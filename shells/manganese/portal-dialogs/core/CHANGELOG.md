# @domicile-desktop/manganese-portal-dialog

## 1.0.0

### Major Changes

- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.

### Minor Changes

- 7867395: Screen Record records a microphone: the default one or one by name, mixed into the sound or on its own track, picked in "Record your screen" and remembered for the next recording.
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
- 9032149: `useWindowPreview` is exported, so a shell can draw a window that is not on
  screen, as manganese's tab cards do.

### Patch Changes

- 607d9cb: A touchpad scroll over the volume or brightness icon moves it with the scroll
  instead of to the end. A click on the screenshot picker's desk keeps the pick,
  and a tap in the color picker picks the pixel tapped. A page's week and time
  pickers offer what its limits allow. An app that is only a menu opens it from
  the tray's menu, and sound card modes can be told apart.
- dcd750d: The window picker shows the plain window or page icon when a window's own can't load, such as offline, instead of the browser's broken image.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 6e014aa: Selecting an area on screen works from the keyboard: Enter selects the middle of the screen, arrow keys move it, Ctrl and the arrow keys size it, and Enter takes it. Tab stays in the picker instead of reaching the windows under it.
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
- 968f8a2: Unplugging a monitor while you select an area for a screenshot no longer squeezes the picture, so the area saved is the one you selected.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- dd97531: An area dragged on a source picker's preview ends when the pointer is let go past the preview's edge, and stops at that edge.
- 0f3235c: A browser window that closes while the share or screenshot picker is up is no longer picked, and never changes which window is shared or saved.
- 6925f52: An area selected for a screenshot or a share stays on the desktop. Before, Save did nothing for one on a monitor plugged in after the screenshot began.
- 18f4439: The component library's `useApps` is now `useAppNames`, from `@domicile-desktop/sdk-component-library/useAppNames`.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- 8b4741d: - A right or middle click on the top bar, a tray icon's menu and a drag in the
    tray leave the keyboard with the window that had it. `PopoverReturnsFocus`
    holds for `ContextMenu` too.
  - An app's file dialog leaves the other monitors usable. `useDialogPin` lets a
    dialog that is not a `ModalDialog` follow its `PinnedDialog`.
  - Dragging an area to share on another monitor keeps the keyboard with the
    picker.
- Updated dependencies [6a51ea9]
- Updated dependencies [b166eff]
- Updated dependencies [b204582]
- Updated dependencies [28da570]
- Updated dependencies [e8f1f41]
- Updated dependencies [014cd90]
- Updated dependencies [5b1e64d]
- Updated dependencies [4809bee]
- Updated dependencies [3cc9d3d]
- Updated dependencies [0e036c0]
- Updated dependencies [6980188]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [1fce39d]
- Updated dependencies [a2bf607]
- Updated dependencies [f934fff]
- Updated dependencies [8fa0909]
- Updated dependencies [79d8d48]
- Updated dependencies [786360e]
- Updated dependencies [1726356]
- Updated dependencies [014cd90]
- Updated dependencies [a600e5f]
- Updated dependencies [0bd9078]
- Updated dependencies [492ef41]
- Updated dependencies [f6dd352]
- Updated dependencies [88a71a0]
- Updated dependencies [432551b]
- Updated dependencies [8530c04]
- Updated dependencies [2a2328a]
- Updated dependencies [dc1279f]
- Updated dependencies [b26f914]
- Updated dependencies [aaea8da]
- Updated dependencies [0e17f91]
- Updated dependencies [9c59e57]
- Updated dependencies [99a0851]
- Updated dependencies [9e97085]
- Updated dependencies [e6e624b]
- Updated dependencies [965e277]
- Updated dependencies [07fbb13]
- Updated dependencies [8635664]
- Updated dependencies [962d6ae]
- Updated dependencies [2243710]
- Updated dependencies [b24d698]
- Updated dependencies [71aa7cc]
- Updated dependencies [ccf321b]
- Updated dependencies [59fc4d9]
- Updated dependencies [9032149]
- Updated dependencies [e33f628]
- Updated dependencies [2af23a9]
- Updated dependencies [014cd90]
- Updated dependencies [37cbbde]
- Updated dependencies [fb2d9c3]
- Updated dependencies [f10bcbf]
- Updated dependencies [c0ef8aa]
- Updated dependencies [6dd0c95]
- Updated dependencies [c76af17]
- Updated dependencies [50db8f5]
- Updated dependencies [d1859af]
- Updated dependencies [3415e55]
- Updated dependencies [621459d]
- Updated dependencies [7a54c77]
- Updated dependencies [0034f1d]
- Updated dependencies [b877231]
- Updated dependencies [aee310e]
- Updated dependencies [b61deb5]
- Updated dependencies [8fa0909]
- Updated dependencies [16fbdc4]
- Updated dependencies [dfd68de]
- Updated dependencies [2285afe]
- Updated dependencies [0dce021]
- Updated dependencies [db55f37]
- Updated dependencies [e8f1f41]
- Updated dependencies [34f4903]
- Updated dependencies [b34ed91]
- Updated dependencies [50b429c]
- Updated dependencies [fc566f5]
- Updated dependencies [c8a08d4]
- Updated dependencies [c0d8052]
- Updated dependencies [c8a08d4]
- Updated dependencies [bf4e447]
- Updated dependencies [a5ed5c5]
- Updated dependencies [7e55522]
- Updated dependencies [0ba7b37]
- Updated dependencies [64647b2]
- Updated dependencies [2af23a9]
- Updated dependencies [f9a241c]
- Updated dependencies [2af23a9]
- Updated dependencies [90e1c93]
- Updated dependencies [0e521a4]
- Updated dependencies [0a21903]
- Updated dependencies [395b9ed]
- Updated dependencies [f934fff]
- Updated dependencies [bd6ceb4]
- Updated dependencies [d9a6e1e]
- Updated dependencies [aaf2e20]
- Updated dependencies [8fa0909]
- Updated dependencies [6f8fea2]
- Updated dependencies [c9c4826]
- Updated dependencies [5b6f014]
- Updated dependencies [a2ee0c9]
- Updated dependencies [28da570]
- Updated dependencies [3838b39]
- Updated dependencies [80db3ab]
- Updated dependencies [86b0209]
- Updated dependencies [83d6c24]
- Updated dependencies [cb357cb]
- Updated dependencies [0317ce5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [4521f7e]
- Updated dependencies [20fe2b7]
- Updated dependencies [5125095]
- Updated dependencies [2467684]
- Updated dependencies [e1bc029]
- Updated dependencies [9045d2a]
- Updated dependencies [c7b527c]
- Updated dependencies [40a7dab]
- Updated dependencies [17eeea5]
- Updated dependencies [689daa6]
- Updated dependencies [e011b27]
- Updated dependencies [0bf1cdc]
- Updated dependencies [2c43780]
- Updated dependencies [78733ca]
- Updated dependencies [525150c]
- Updated dependencies [985afe5]
- Updated dependencies [0f3235c]
- Updated dependencies [ee26dd2]
- Updated dependencies [24f66a6]
- Updated dependencies [00a880a]
- Updated dependencies [7867395]
- Updated dependencies [35faa36]
- Updated dependencies [44f5935]
- Updated dependencies [014cd90]
- Updated dependencies [b9abd20]
- Updated dependencies [ec55770]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [4521f7e]
- Updated dependencies [bf2bb87]
- Updated dependencies [8ab0523]
- Updated dependencies [a58dc45]
- Updated dependencies [56c09d7]
- Updated dependencies [7244252]
- Updated dependencies [082ddd7]
- Updated dependencies [4d479d1]
- Updated dependencies [343876f]
- Updated dependencies [7ec5e72]
- Updated dependencies [330a48e]
- Updated dependencies [9e7b2b6]
- Updated dependencies [014cd90]
- Updated dependencies [91fdd54]
- Updated dependencies [5bac2d8]
- Updated dependencies [2759ed8]
- Updated dependencies [bb1ebae]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [e1b32d7]
- Updated dependencies [c281842]
- Updated dependencies [27db304]
- Updated dependencies [dfd68de]
- Updated dependencies [02e8509]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [6ab65f6]
- Updated dependencies [9d95c3f]
- Updated dependencies [47c56ec]
- Updated dependencies [11f0869]
- Updated dependencies [8231489]
- Updated dependencies [d984e8c]
- Updated dependencies [abaae39]
- Updated dependencies [3e5a295]
- Updated dependencies [6dd0c95]
- Updated dependencies [737071c]
- Updated dependencies [7710982]
- Updated dependencies [fc08728]
- Updated dependencies [6eaa778]
- Updated dependencies [014cd90]
- Updated dependencies [aef2cec]
- Updated dependencies [c62c1b2]
- Updated dependencies [2af23a9]
- Updated dependencies [894d8e4]
- Updated dependencies [8de878a]
- Updated dependencies [e53c8f2]
- Updated dependencies [014cd90]
- Updated dependencies [dd18fa8]
- Updated dependencies [5aa6c72]
- Updated dependencies [089b085]
- Updated dependencies [b977b8a]
- Updated dependencies [9b98109]
- Updated dependencies [90e1c93]
- Updated dependencies [87eba5d]
- Updated dependencies [76a52f9]
- Updated dependencies [ada1d03]
- Updated dependencies [f934fff]
- Updated dependencies [12b97e0]
- Updated dependencies [0f3235c]
- Updated dependencies [c8cee4c]
- Updated dependencies [7839ab1]
- Updated dependencies [75e8028]
- Updated dependencies [7a54c77]
- Updated dependencies [e3d7275]
- Updated dependencies [dde534b]
- Updated dependencies [014cd90]
- Updated dependencies [2af23a9]
- Updated dependencies [3e5e3ff]
- Updated dependencies [d844b7e]
- Updated dependencies [0d2c667]
- Updated dependencies [3cc9d3d]
- Updated dependencies [be671b8]
- Updated dependencies [33bb81c]
- Updated dependencies [68fe399]
- Updated dependencies [0966517]
- Updated dependencies [78df226]
- Updated dependencies [96b06ae]
- Updated dependencies [851be50]
- Updated dependencies [ccabdf6]
- Updated dependencies [2af23a9]
- Updated dependencies [5360822]
- Updated dependencies [cc64389]
- Updated dependencies [ebfa98f]
- Updated dependencies [55d3d53]
- Updated dependencies [cd7e775]
- Updated dependencies [cf5415d]
- Updated dependencies [014cd90]
- Updated dependencies [dd380a0]
- Updated dependencies [a584760]
- Updated dependencies [f934fff]
- Updated dependencies [d17c605]
- Updated dependencies [aecbd9d]
- Updated dependencies [3d00b21]
- Updated dependencies [18f4439]
- Updated dependencies [cc0a855]
- Updated dependencies [4c5811c]
- Updated dependencies [d529513]
- Updated dependencies [8b4741d]
- Updated dependencies [836230d]
- Updated dependencies [77ad5ec]
- Updated dependencies [a64fb76]
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/sdk@4.0.0
