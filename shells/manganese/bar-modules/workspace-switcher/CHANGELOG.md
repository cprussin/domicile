# @domicile-desktop/manganese-bar-module-workspace-switcher

## 1.3.0

### Minor Changes

- 9032149: Resting the pointer on a workspace chip opens its card: the workspace's name
  and its windows' titles, the rest summed up as "N more". Cards stay closed
  while the overview is open. `useWorkspaces()` has `titles` for it, filled from
  `titlesByWorkspace`; a shell that provides `WorkspacesContext` itself must
  fill it.
- 9032149: `TooltipGroup` opens the next tooltip in it at once while one is open, as
  Chrome's tab cards do. Manganese groups its tabs' and workspace chips' cards.
  A tab's card stays shut while the tab is dragged, and the `windows.tabPictures`
  shell option turns tab-card pictures off.

### Patch Changes

- e33f628: The bar's buttons share one `barButton` Panda pattern, from `@domicile-desktop/manganese-bar/panda-preset`. A package whose CSS a shell emits can take its Panda config from `packagePandaConfig` in `@domicile-desktop/sdk-component-library/panda-package-config`.
- 20b26f3: Send a window flying into its workspace's chip in the bar, grow a client's dialog out of the window it is for, and land a dropped window on a spring. The window model remembers the window each client window is a dialog for (`opener`), and the workspace switcher marks each chip with `WORKSPACE_CHIP`.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- d3dcb84: A browser window an agent works in runs as shown on a hidden workspace, a screenshot of it is refused at once rather than timing out, the MCP server hints agents to work on a workspace the user isn't on, its batch results read a line a step, and manganese's workspace switcher dots workspaces an agent is working on.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- fb2d9c3: Move the shell's surfaces onto the `springs.*` tokens:
  
  - `Popover` grows from its trigger, and `ModalDialog` takes an `origin` (or a `DialogOrigin` around it) to spring from and back into. Portal dialogs and the file picker spring from the window that asked, and the launcher from the bar button that opened it.
  - `SlideOver`, `Toaster` and `LevelToast` move on springs; a swiped toast leaves at the speed it was let go.
  - What is in a `ListRow` drawer fades and slides into place on springs.
  - Menus, `Select` lists and tooltips fade in rising 2px off their anchor.
  - The region picker's corners snap out on a spring when let go, and the recording toolbar springs in.
  - The lock's clock and field, page dialogs and the workspace switcher's highlight move on springs.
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
- Updated dependencies [f984684]
- Updated dependencies [9032149]
- Updated dependencies [8635664]
- Updated dependencies [a2b799c]
- Updated dependencies [99a0851]
- Updated dependencies [0f3235c]
- Updated dependencies [5701ee7]
- Updated dependencies [7ef68c9]
- Updated dependencies [6f8fea2]
- Updated dependencies [04cf220]
- Updated dependencies [2a2328a]
- Updated dependencies [0034f1d]
- Updated dependencies [bf012f0]
- Updated dependencies [0317ce5]
- Updated dependencies [4521f7e]
- Updated dependencies [9045d2a]
- Updated dependencies [d85cc61]
- Updated dependencies [c18b1a0]
- Updated dependencies [d529513]
- Updated dependencies [8231489]
- Updated dependencies [ebfa98f]
- Updated dependencies [b9abd20]
- Updated dependencies [6980188]
- Updated dependencies [e33f628]
- Updated dependencies [b2984a2]
- Updated dependencies [bfc6e43]
- Updated dependencies [0e17f91]
- Updated dependencies [0f3235c]
- Updated dependencies [8b27261]
- Updated dependencies [330a48e]
- Updated dependencies [fdf293c]
- Updated dependencies [96b06ae]
- Updated dependencies [87eba5d]
- Updated dependencies [20b26f3]
- Updated dependencies [aecbd9d]
- Updated dependencies [ec55770]
- Updated dependencies [56c09d7]
- Updated dependencies [cc64389]
- Updated dependencies [9e97085]
- Updated dependencies [1fce39d]
- Updated dependencies [d3dcb84]
- Updated dependencies [c8a08d4]
- Updated dependencies [71aa7cc]
- Updated dependencies [cb357cb]
- Updated dependencies [aaea8da]
- Updated dependencies [a64fb76]
- Updated dependencies [50b429c]
- Updated dependencies [4befcbd]
- Updated dependencies [cbfa4d1]
- Updated dependencies [72d3e73]
- Updated dependencies [06fcd97]
- Updated dependencies [88a71a0]
- Updated dependencies [02e8509]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d529513]
- Updated dependencies [dd18fa8]
- Updated dependencies [9032149]
- Updated dependencies [c8a08d4]
- Updated dependencies [eb50db0]
- Updated dependencies [d095a02]
- Updated dependencies [525150c]
- Updated dependencies [fb2d9c3]
- Updated dependencies [9511236]
- Updated dependencies [db55f37]
- Updated dependencies [0f3235c]
- Updated dependencies [338bc2a]
- Updated dependencies [4521f7e]
- Updated dependencies [28ee931]
- Updated dependencies [0966517]
- Updated dependencies [4d479d1]
- Updated dependencies [c62c1b2]
- Updated dependencies [d529513]
- Updated dependencies [d9a6e1e]
- Updated dependencies [59fc4d9]
- Updated dependencies [1fce39d]
- Updated dependencies [e3ccef6]
- Updated dependencies [dc1279f]
- Updated dependencies [8c99222]
- Updated dependencies [68fe399]
- Updated dependencies [7c1bae7]
- Updated dependencies [8ab0523]
- Updated dependencies [00a880a]
- Updated dependencies [d81b449]
- Updated dependencies [d529513]
- Updated dependencies [0f3235c]
- Updated dependencies [bf4e447]
- Updated dependencies [9032149]
- Updated dependencies [8fa0909]
- Updated dependencies [2b6671c]
- Updated dependencies [d529513]
- Updated dependencies [0bf1cdc]
- Updated dependencies [0a271ee]
- Updated dependencies [2ac436e]
- Updated dependencies [e473cc9]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d984e8c]
- Updated dependencies [6dd0c95]
- Updated dependencies [4fc311d]
- Updated dependencies [33ff97a]
- Updated dependencies [9c59e57]
- Updated dependencies [cf81dad]
- Updated dependencies [19fd61f]
- Updated dependencies [c7b527c]
- Updated dependencies [27db304]
  - @domicile-desktop/manganese-window-management@3.0.0
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/manganese-bar@1.2.0

## 1.2.1

### Patch Changes

- bc4e5bf: Switching workspaces no longer restyles and lays out the whole desk in the middle of the switch. The switcher's highlight measures its chip after the frame's layout, so the slide's first frame starts sooner.
- Updated dependencies [6f4cabd]
- Updated dependencies [02fe478]
- Updated dependencies [b7d85c0]
- Updated dependencies [394ecc7]
- Updated dependencies [8f74f44]
- Updated dependencies [d3978bb]
- Updated dependencies [2794947]
- Updated dependencies [0e71fa1]
- Updated dependencies [0ee4ce8]
- Updated dependencies [d194a0d]
- Updated dependencies [ce56535]
- Updated dependencies [3aaca85]
- Updated dependencies [3977a25]
- Updated dependencies [94f365b]
- Updated dependencies [64bda78]
- Updated dependencies [0492adf]
- Updated dependencies [5ef4689]
- Updated dependencies [a77b1e0]
- Updated dependencies [3e37020]
- Updated dependencies [cd75f9a]
- Updated dependencies [5090cbd]
- Updated dependencies [09a3ad4]
- Updated dependencies [24b88fb]
- Updated dependencies [b0fad3c]
- Updated dependencies [728d513]
- Updated dependencies [d566f68]
- Updated dependencies [86c57d9]
- Updated dependencies [5a70826]
- Updated dependencies [dba9a81]
- Updated dependencies [57f6fe2]
- Updated dependencies [5c11ddc]
- Updated dependencies [382819f]
- Updated dependencies [befeb71]
- Updated dependencies [4a4f057]
- Updated dependencies [5b3650f]
- Updated dependencies [4b7a878]
- Updated dependencies [ebfad4b]
- Updated dependencies [2bf4b1b]
- Updated dependencies [1cbbfb5]
- Updated dependencies [adb0ef5]
- Updated dependencies [5a896a8]
- Updated dependencies [637cc16]
- Updated dependencies [28238ca]
- Updated dependencies [6a0772b]
- Updated dependencies [d1b3ab9]
- Updated dependencies [69247ca]
- Updated dependencies [eaa92c7]
- Updated dependencies [537a8d8]
- Updated dependencies [4799f21]
- Updated dependencies [bc8db8f]
- Updated dependencies [e3d8320]
- Updated dependencies [876c824]
- Updated dependencies [14704ae]
- Updated dependencies [18c887f]
- Updated dependencies [3600d3b]
- Updated dependencies [0a23f7c]
- Updated dependencies [9c805c4]
- Updated dependencies [9bd54ab]
- Updated dependencies [9ea68bf]
- Updated dependencies [a2cab16]
- Updated dependencies [09be8b7]
- Updated dependencies [dabcc0c]
- Updated dependencies [da632d6]
- Updated dependencies [e4f3394]
- Updated dependencies [e7b707c]
- Updated dependencies [756c1bd]
- Updated dependencies [60e5932]
- Updated dependencies [133ce8a]
- Updated dependencies [e458dd7]
- Updated dependencies [b95da52]
- Updated dependencies [1209f22]
- Updated dependencies [bab0ed1]
- Updated dependencies [6e41263]
- Updated dependencies [19cc2c5]
- Updated dependencies [a5ade39]
- Updated dependencies [5315b06]
- Updated dependencies [5fe0d76]
- Updated dependencies [52a2a9c]
- Updated dependencies [6e41263]
- Updated dependencies [0c5f1ce]
- Updated dependencies [b5edfcd]
  - @domicile-desktop/component-library@2.2.0
  - @domicile-desktop/manganese-window-management@2.0.0
  - @domicile-desktop/manganese-bar@1.1.3

## 1.2.0

### Minor Changes

- 62ccd23: Manganese has an overview: each monitor's workspaces at once, with their live windows. Open it with Meta+O, a four-finger pinch in, or the new button before the workspaces in the bar. Click a workspace or a window to go there, or drag a window onto another workspace to move it. A four-finger pinch out opens the launcher, whose button now shows a sparkle that twinkles when pointed at. The component library adds `AnimatedSparkleIcon`.

### Patch Changes

- e481089: The workspace switcher's white chip slides to the new workspace with a small bounce, and each number turns black as the chip passes under it.
- 75708d7: The workspace switcher's chip slides smoothly when a workspace comes or goes at the end of the row: the bar items beside its empty middle no longer clip while they resize (`FluidItem`'s new `overflow` prop), and the chip's clip no longer depends on the row's width.
- Updated dependencies [f9bbf5d]
- Updated dependencies [28e836c]
- Updated dependencies [76c4390]
- Updated dependencies [6930e8f]
- Updated dependencies [c664ef4]
- Updated dependencies [7371c33]
- Updated dependencies [1af639c]
- Updated dependencies [cd7e4ba]
- Updated dependencies [b3e7457]
- Updated dependencies [62ccd23]
- Updated dependencies [55194ce]
- Updated dependencies [8375015]
- Updated dependencies [bb1e4cb]
- Updated dependencies [c1988f7]
- Updated dependencies [f6dc5b2]
- Updated dependencies [e2a04a5]
- Updated dependencies [e81703a]
- Updated dependencies [174918e]
- Updated dependencies [e2418db]
- Updated dependencies [1df09a6]
- Updated dependencies [f592184]
- Updated dependencies [18413ff]
- Updated dependencies [69fe0d8]
- Updated dependencies [3d22f74]
- Updated dependencies [92a4035]
- Updated dependencies [a354497]
- Updated dependencies [280ce42]
- Updated dependencies [75708d7]
- Updated dependencies [9246b97]
- Updated dependencies [50318b4]
- Updated dependencies [f4f993a]
- Updated dependencies [87ad25a]
- Updated dependencies [56adc6f]
- Updated dependencies [eeb9468]
  - @domicile-desktop/component-library@2.1.0
  - @domicile-desktop/manganese-window-management@1.3.0
  - @domicile-desktop/manganese-bar@1.1.2

## 1.1.1

### Patch Changes

- a333799: Crossfade the workspace switcher's chip between workspaces again.
- Updated dependencies [fdad979]
  - @domicile-desktop/manganese-window-management@1.2.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-bar@1.1.1

## 1.1.0

### Minor Changes

- 44f23d6: The top bar is easier to read: the clock is larger, workspaces are numbers with the current one on a lit square instead of a white disc, and bar buttons light up as rounded squares like the rest of the desktop.

### Patch Changes

- a62f35a: Bar item text (battery, keyboard layout, Gmail, mode, tray letters) is 13px, like the clock. New `fontSizes.ui` token (13px), the desktop's one text size.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- b4a16b1: Make the current workspace easier to see: a solid white chip, an outline when it's shown on another screen, and brighter numbers for the rest.
- Updated dependencies [aa215a9]
- Updated dependencies [bafd922]
- Updated dependencies [77fd631]
- Updated dependencies [9e60e1e]
- Updated dependencies [a62f35a]
- Updated dependencies [923e65b]
- Updated dependencies [cb4d2f9]
- Updated dependencies [44eb13c]
- Updated dependencies [3980a9a]
- Updated dependencies [c7a232d]
- Updated dependencies [59b3d65]
- Updated dependencies [66d220b]
- Updated dependencies [a2def76]
- Updated dependencies [eca2588]
- Updated dependencies [f15f43a]
- Updated dependencies [7c8d9e2]
- Updated dependencies [fc3ee2f]
- Updated dependencies [9d0934e]
- Updated dependencies [bb92965]
- Updated dependencies [a9a62e8]
- Updated dependencies [fa78a81]
- Updated dependencies [509f948]
- Updated dependencies [1062efc]
- Updated dependencies [a2ee8ea]
- Updated dependencies [c80cd2a]
- Updated dependencies [e455955]
- Updated dependencies [9fe15f8]
- Updated dependencies [f71cc09]
- Updated dependencies [aeb6f92]
- Updated dependencies [7c948b4]
- Updated dependencies [f3cb310]
- Updated dependencies [e60eb1f]
- Updated dependencies [ab2d2f0]
- Updated dependencies [0e8c788]
- Updated dependencies [62a671f]
- Updated dependencies [a1569c6]
- Updated dependencies [6fecbbd]
- Updated dependencies [258d9aa]
- Updated dependencies [d9f5353]
- Updated dependencies [fb9e591]
- Updated dependencies [14e6071]
- Updated dependencies [56e1c22]
- Updated dependencies [e0bf6c2]
- Updated dependencies [7646678]
- Updated dependencies [920763e]
- Updated dependencies [98d378e]
- Updated dependencies [83f9f2d]
- Updated dependencies [54472b5]
- Updated dependencies [64b22f3]
- Updated dependencies [542a309]
- Updated dependencies [506b12f]
- Updated dependencies [a390b06]
- Updated dependencies [00e5da2]
- Updated dependencies [75b9403]
- Updated dependencies [3f7e261]
- Updated dependencies [b49fa3a]
- Updated dependencies [c9c75a8]
- Updated dependencies [8bc5b85]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [2d2289b]
- Updated dependencies [7a29c8f]
- Updated dependencies [a113605]
- Updated dependencies [4967b5d]
- Updated dependencies [be59aae]
- Updated dependencies [9b8a4f0]
- Updated dependencies [44d0983]
- Updated dependencies [7ac9e00]
- Updated dependencies [6825067]
- Updated dependencies [cd02e0e]
- Updated dependencies [452a746]
- Updated dependencies [840418d]
- Updated dependencies [7aa450b]
- Updated dependencies [1ad2756]
- Updated dependencies [a472a59]
- Updated dependencies [93f015d]
- Updated dependencies [e781b22]
- Updated dependencies [6b2a242]
- Updated dependencies [9a0cf19]
- Updated dependencies [2425185]
- Updated dependencies [e1205bb]
- Updated dependencies [40d7378]
- Updated dependencies [1fcf33a]
- Updated dependencies [c4b7781]
- Updated dependencies [670713c]
- Updated dependencies [e7cbd52]
- Updated dependencies [8bc5b85]
- Updated dependencies [4ee2c21]
- Updated dependencies [3146073]
- Updated dependencies [d210cae]
- Updated dependencies [d95ffb2]
- Updated dependencies [e83ec4a]
- Updated dependencies [7a786a4]
- Updated dependencies [4759ab2]
- Updated dependencies [48ab992]
- Updated dependencies [3bb9bd5]
- Updated dependencies [0f4582e]
- Updated dependencies [d80e2f5]
- Updated dependencies [58d2cfe]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [a5bff8c]
- Updated dependencies [52a1d65]
- Updated dependencies [3e5b976]
- Updated dependencies [50f2549]
- Updated dependencies [d138939]
- Updated dependencies [4064278]
- Updated dependencies [f4a973d]
- Updated dependencies [341debf]
- Updated dependencies [599d60f]
- Updated dependencies [74a9564]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [c4fe915]
- Updated dependencies [065ff4b]
- Updated dependencies [1e2aeca]
- Updated dependencies [45c846a]
- Updated dependencies [0bbe0f9]
- Updated dependencies [acfe355]
- Updated dependencies [b39d80e]
- Updated dependencies [21b82af]
- Updated dependencies [427c184]
- Updated dependencies [ee63a45]
- Updated dependencies [f8b1742]
- Updated dependencies [e97b6b2]
- Updated dependencies [0abccd9]
- Updated dependencies [5a6a4fc]
- Updated dependencies [ca8979b]
- Updated dependencies [dc66097]
- Updated dependencies [25b9bd3]
- Updated dependencies [113dabe]
- Updated dependencies [0bd0d2a]
- Updated dependencies [6a34b99]
- Updated dependencies [da8b0a7]
- Updated dependencies [48d5b1a]
- Updated dependencies [559480f]
- Updated dependencies [f45bf2b]
- Updated dependencies [4096040]
- Updated dependencies [078546d]
- Updated dependencies [46f285a]
- Updated dependencies [b741b92]
- Updated dependencies [570e7bb]
- Updated dependencies [2edc3c1]
- Updated dependencies [b241f68]
- Updated dependencies [5d2376e]
- Updated dependencies [6c3db42]
- Updated dependencies [0c58b28]
- Updated dependencies [d3847ed]
- Updated dependencies [eb6b52a]
- Updated dependencies [d862eaa]
- Updated dependencies [63728a9]
- Updated dependencies [bc587f5]
  - @domicile-desktop/manganese-window-management@1.1.0
  - @domicile-desktop/component-library@2.0.0
  - @domicile-desktop/manganese-bar@1.1.0

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- Updated dependencies [c705ff5]
- Updated dependencies [2056529]
  - @domicile-desktop/manganese-window-management@1.0.0
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/manganese-bar@1.0.0
