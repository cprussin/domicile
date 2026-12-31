# @domicile-desktop/manganese-bar

## 1.2.0

### Minor Changes

- e33f628: The bar's buttons share one `barButton` Panda pattern, from `@domicile-desktop/manganese-bar/panda-preset`. A package whose CSS a shell emits can take its Panda config from `packagePandaConfig` in `@domicile-desktop/sdk-component-library/panda-package-config`.

### Patch Changes

- 607d9cb: A touchpad scroll over the volume or brightness icon moves it with the scroll
  instead of to the end. A click on the screenshot picker's desk keeps the pick,
  and a tap in the color picker picks the pixel tapped. A page's week and time
  pickers offer what its limits allow. An app that is only a menu opens it from
  the tray's menu, and sound card modes can be told apart.
- c8c803b: The bar draws its icons in the dark theme's colors in both themes, as its scrim is dark. Its warnings, such as Bluetooth being unavailable, were a dark brown that barely showed in the light theme.
- f6dd352: A panel or menu opened from Manganese's bar takes the keyboard while it is open. Over a native app, the keymap list, tray icons, downloads and other bar panels left it with the app: Escape went to the app and the panel stayed up.
  
  `PopoverTakesKeyboard` says how popovers and context menus inside it take the keyboard.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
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
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- 8b4741d: - A right or middle click on the top bar, a tray icon's menu and a drag in the
    tray leave the keyboard with the window that had it. `PopoverReturnsFocus`
    holds for `ContextMenu` too.
  - An app's file dialog leaves the other monitors usable. `useDialogPin` lets a
    dialog that is not a `ModalDialog` follow its `PinnedDialog`.
  - Dragging an area to share on another monitor keeps the keyboard with the
    picker.
- 77ad5ec: A press on the top bar leaves the focus on nothing, once any panel it opened
  closes, so the window with the keyboard takes it back. `PopoverReturnsFocus`
  says whether the popovers inside give focus back to their triggers.
- Updated dependencies [6a51ea9]
- Updated dependencies [5b1e64d]
- Updated dependencies [4809bee]
- Updated dependencies [3cc9d3d]
- Updated dependencies [0e036c0]
- Updated dependencies [6980188]
- Updated dependencies [1fce39d]
- Updated dependencies [a2bf607]
- Updated dependencies [f934fff]
- Updated dependencies [0bd9078]
- Updated dependencies [492ef41]
- Updated dependencies [f6dd352]
- Updated dependencies [88a71a0]
- Updated dependencies [8530c04]
- Updated dependencies [dc1279f]
- Updated dependencies [b26f914]
- Updated dependencies [0e17f91]
- Updated dependencies [9c59e57]
- Updated dependencies [99a0851]
- Updated dependencies [9e97085]
- Updated dependencies [e6e624b]
- Updated dependencies [8635664]
- Updated dependencies [b24d698]
- Updated dependencies [71aa7cc]
- Updated dependencies [ccf321b]
- Updated dependencies [59fc4d9]
- Updated dependencies [9032149]
- Updated dependencies [e33f628]
- Updated dependencies [37cbbde]
- Updated dependencies [fb2d9c3]
- Updated dependencies [f10bcbf]
- Updated dependencies [50db8f5]
- Updated dependencies [621459d]
- Updated dependencies [7a54c77]
- Updated dependencies [0034f1d]
- Updated dependencies [b877231]
- Updated dependencies [aee310e]
- Updated dependencies [16fbdc4]
- Updated dependencies [db55f37]
- Updated dependencies [50b429c]
- Updated dependencies [c8a08d4]
- Updated dependencies [c8a08d4]
- Updated dependencies [bf4e447]
- Updated dependencies [0ba7b37]
- Updated dependencies [64647b2]
- Updated dependencies [0a21903]
- Updated dependencies [f934fff]
- Updated dependencies [d9a6e1e]
- Updated dependencies [aaf2e20]
- Updated dependencies [6f8fea2]
- Updated dependencies [5b6f014]
- Updated dependencies [0317ce5]
- Updated dependencies [4521f7e]
- Updated dependencies [20fe2b7]
- Updated dependencies [5125095]
- Updated dependencies [2467684]
- Updated dependencies [e1bc029]
- Updated dependencies [9045d2a]
- Updated dependencies [c7b527c]
- Updated dependencies [17eeea5]
- Updated dependencies [689daa6]
- Updated dependencies [0bf1cdc]
- Updated dependencies [525150c]
- Updated dependencies [0f3235c]
- Updated dependencies [35faa36]
- Updated dependencies [c7b527c]
- Updated dependencies [b9abd20]
- Updated dependencies [ec55770]
- Updated dependencies [4521f7e]
- Updated dependencies [8ab0523]
- Updated dependencies [56c09d7]
- Updated dependencies [7244252]
- Updated dependencies [4d479d1]
- Updated dependencies [7ec5e72]
- Updated dependencies [9e7b2b6]
- Updated dependencies [9e97085]
- Updated dependencies [5bac2d8]
- Updated dependencies [bb1ebae]
- Updated dependencies [8fa0909]
- Updated dependencies [27db304]
- Updated dependencies [dfd68de]
- Updated dependencies [02e8509]
- Updated dependencies [2ac436e]
- Updated dependencies [6ab65f6]
- Updated dependencies [9d95c3f]
- Updated dependencies [47c56ec]
- Updated dependencies [11f0869]
- Updated dependencies [8231489]
- Updated dependencies [afdb44a]
- Updated dependencies [7710982]
- Updated dependencies [fc08728]
- Updated dependencies [6eaa778]
- Updated dependencies [aef2cec]
- Updated dependencies [894d8e4]
- Updated dependencies [e53c8f2]
- Updated dependencies [dd18fa8]
- Updated dependencies [9b98109]
- Updated dependencies [87eba5d]
- Updated dependencies [d1cd0a1]
- Updated dependencies [f934fff]
- Updated dependencies [b2984a2]
- Updated dependencies [c8cee4c]
- Updated dependencies [dde534b]
- Updated dependencies [33bb81c]
- Updated dependencies [68fe399]
- Updated dependencies [0966517]
- Updated dependencies [78df226]
- Updated dependencies [96b06ae]
- Updated dependencies [ccabdf6]
- Updated dependencies [cc64389]
- Updated dependencies [cf5415d]
- Updated dependencies [dd380a0]
- Updated dependencies [f934fff]
- Updated dependencies [d17c605]
- Updated dependencies [3d00b21]
- Updated dependencies [18f4439]
- Updated dependencies [4c5811c]
- Updated dependencies [d529513]
- Updated dependencies [8b4741d]
- Updated dependencies [77ad5ec]
- Updated dependencies [a64fb76]
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/sdk-react@1.0.0

## 1.1.3

### Patch Changes

- Updated dependencies [6f4cabd]
- Updated dependencies [02fe478]
- Updated dependencies [b7d85c0]
- Updated dependencies [394ecc7]
- Updated dependencies [2794947]
- Updated dependencies [d194a0d]
- Updated dependencies [ce56535]
- Updated dependencies [3977a25]
- Updated dependencies [728d513]
- Updated dependencies [86c57d9]
- Updated dependencies [dba9a81]
- Updated dependencies [382819f]
- Updated dependencies [4a4f057]
- Updated dependencies [5b3650f]
- Updated dependencies [2bf4b1b]
- Updated dependencies [1cbbfb5]
- Updated dependencies [adb0ef5]
- Updated dependencies [28238ca]
- Updated dependencies [69247ca]
- Updated dependencies [4799f21]
- Updated dependencies [14704ae]
- Updated dependencies [3600d3b]
- Updated dependencies [dabcc0c]
- Updated dependencies [133ce8a]
- Updated dependencies [b95da52]
- Updated dependencies [5fe0d76]
- Updated dependencies [6e41263]
  - @domicile-desktop/component-library@2.2.0
  - @domicile-desktop/manganese-host@2.0.3

## 1.1.2

### Patch Changes

- 75708d7: The workspace switcher's chip slides smoothly when a workspace comes or goes at the end of the row: the bar items beside its empty middle no longer clip while they resize (`FluidItem`'s new `overflow` prop), and the chip's clip no longer depends on the row's width.
- Updated dependencies [f9bbf5d]
- Updated dependencies [62ccd23]
- Updated dependencies [c1988f7]
- Updated dependencies [e81703a]
- Updated dependencies [3d22f74]
- Updated dependencies [75708d7]
- Updated dependencies [50318b4]
- Updated dependencies [eeb9468]
  - @domicile-desktop/component-library@2.1.0
  - @domicile-desktop/manganese-host@2.0.2

## 1.1.1

### Patch Changes

- @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-host@2.0.1

## 1.1.0

### Minor Changes

- f71cc09: The Downloads bar item's panel opens by itself as a download starts, on the screen with the keyboard, and stays until dismissed. Removed downloads slide out as cleared notifications do. As the last download finishes, the item eases from its percent to a check and "Done", then back to its icon. Opening a file no app opens says so, in the downloads panel and in the launcher, instead of doing nothing.
  
  - `LeavingRow` and `useLeavingRows` (component library) hold the notification drawer's arrive and leave motion; `ListRow` takes it as `motion`.
  - `Bar` has `popsUp`: whether an item may open its panel by itself.
  - `opens` and `nothingOpens` (`@domicile-desktop/system-apps/opens`) ask `domicile open --which` before opening a file.
  - `Launcher` takes `opens`.
- 54472b5: Bar items ease in, out and between widths: each sits in a new `FluidItem`, which follows its content's width, fades as it comes and goes, and keeps what left drawn until it has faded. Quick settings' icons do the same. `QuickSettingsParts.Indicators` is now a list of components, one per icon.
- b49fa3a: Add a Google Messages bar item: Messages for web in a panel, with a count of its new messages. Popovers can stay mounted while closed and open from triggers on other bars, and a bar item's panel can keep the keyboard.

### Patch Changes

- 9e60e1e: The bar's right-hand items are spaced evenly and a little wider apart: the battery readout is inset like the icon buttons around it. The Gmail counter keeps its text clear of its rounded ends.
- aeb6f92: The Downloads panel stays put as the bar item grows and shrinks: items on the bar's right grow leftward, keeping their right edges still, and the panel hangs from the item's end. `FluidItem` gains `anchor`. The resting Downloads item has no empty space after its icon.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- Updated dependencies [bafd922]
- Updated dependencies [77fd631]
- Updated dependencies [6bbc80b]
- Updated dependencies [a62f35a]
- Updated dependencies [923e65b]
- Updated dependencies [cb4d2f9]
- Updated dependencies [44eb13c]
- Updated dependencies [3980a9a]
- Updated dependencies [c7a232d]
- Updated dependencies [66d220b]
- Updated dependencies [a2def76]
- Updated dependencies [eca2588]
- Updated dependencies [f15f43a]
- Updated dependencies [7c8d9e2]
- Updated dependencies [fc3ee2f]
- Updated dependencies [9d0934e]
- Updated dependencies [a9a62e8]
- Updated dependencies [fa78a81]
- Updated dependencies [509f948]
- Updated dependencies [a2ee8ea]
- Updated dependencies [c80cd2a]
- Updated dependencies [f71cc09]
- Updated dependencies [aeb6f92]
- Updated dependencies [ab2d2f0]
- Updated dependencies [0e8c788]
- Updated dependencies [a1569c6]
- Updated dependencies [6fecbbd]
- Updated dependencies [258d9aa]
- Updated dependencies [d9f5353]
- Updated dependencies [fb9e591]
- Updated dependencies [14e6071]
- Updated dependencies [56e1c22]
- Updated dependencies [54472b5]
- Updated dependencies [506b12f]
- Updated dependencies [00e5da2]
- Updated dependencies [75b9403]
- Updated dependencies [3f7e261]
- Updated dependencies [b49fa3a]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [2d2289b]
- Updated dependencies [7a29c8f]
- Updated dependencies [4967b5d]
- Updated dependencies [be59aae]
- Updated dependencies [44d0983]
- Updated dependencies [7ac9e00]
- Updated dependencies [6825067]
- Updated dependencies [cd02e0e]
- Updated dependencies [840418d]
- Updated dependencies [7aa450b]
- Updated dependencies [a472a59]
- Updated dependencies [e1205bb]
- Updated dependencies [40d7378]
- Updated dependencies [670713c]
- Updated dependencies [e7cbd52]
- Updated dependencies [8bc5b85]
- Updated dependencies [4ee2c21]
- Updated dependencies [3146073]
- Updated dependencies [e83ec4a]
- Updated dependencies [7a786a4]
- Updated dependencies [4759ab2]
- Updated dependencies [0f4582e]
- Updated dependencies [d80e2f5]
- Updated dependencies [58d2cfe]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [a5bff8c]
- Updated dependencies [52a1d65]
- Updated dependencies [3e5b976]
- Updated dependencies [d138939]
- Updated dependencies [4064278]
- Updated dependencies [f4a973d]
- Updated dependencies [341debf]
- Updated dependencies [ae7874c]
- Updated dependencies [599d60f]
- Updated dependencies [74a9564]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [c4fe915]
- Updated dependencies [065ff4b]
- Updated dependencies [1e2aeca]
- Updated dependencies [b39d80e]
- Updated dependencies [21b82af]
- Updated dependencies [427c184]
- Updated dependencies [ee63a45]
- Updated dependencies [5a6a4fc]
- Updated dependencies [25b9bd3]
- Updated dependencies [113dabe]
- Updated dependencies [0bd0d2a]
- Updated dependencies [1971d87]
- Updated dependencies [b741b92]
- Updated dependencies [570e7bb]
- Updated dependencies [2edc3c1]
- Updated dependencies [b241f68]
- Updated dependencies [5d2376e]
- Updated dependencies [6c3db42]
- Updated dependencies [eb6b52a]
- Updated dependencies [63728a9]
  - @domicile-desktop/component-library@2.0.0
  - @domicile-desktop/manganese-host@2.0.0

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/manganese-host@1.0.0
