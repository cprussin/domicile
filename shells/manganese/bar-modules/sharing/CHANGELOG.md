# @domicile-desktop/manganese-bar-module-sharing

## 2.0.0

### Major Changes

- 584d729: The agents in control are their own bar module,
  `@domicile-desktop/manganese-bar-module-agents`. `<Agents />` moved there from
  `@domicile-desktop/manganese-bar-module-sharing/agents`, which is gone; the
  sharing module is the screen-sharing indicator alone.

### Minor Changes

- 1fce39d: Manganese shows what agents are using: a violet ring and the agent's name around each window it uses, its own named pointer, a "You're using this window" banner with Give back on a window the user took, and the windows it uses in the agent pill with Take over. The component library adds the `agent` and `onAgent` colors.
- c18b1a0: An agent seat's pointer and keyboard reach browser windows at desk positions. The compositor sends each step to the browser as `agent_input`, which hit tests the desk point to the page under it, refuses the shell's own page, carries drags between pages, and answers `agent_input_reached`. The user's own press or key in a browser window an agent holds takes it. Manganese draws an agent's ring, name and pointer on browser windows too, and its agent pill lists the browser windows an agent uses.
- 6f8fea2: Taking a window from an agent says so plainly. The window's ring turns amber and its tag reads "Paused", a banner slides down under its title bar with Give back and Hide, the agent's pointer turns gray there, and the agent pill turns amber. Rings fade in and out. Adds the `agentPaused` color token.
- 014cd90: A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.
  
  - `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
  - `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.

### Patch Changes

- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- aee310e: An app that asks for something while the desktop is locked shows its name and icon, and the apps or picture it offers, once you unlock. `PortalDialogs` holds a new question back until the unlock. `useAppNames` reads again on unlock, and its desktop now needs `session`.
- 0ba7b37: Accessibility fixes. A `Popover` is named by its `title`, its new `label` or its first `Panel`'s heading, and `PanelHeader` no longer takes `titleId`. `Drilldown` moves focus into the detail it opens and back out. Level meters are named, `TabRail`'s tabs and a notification's summary show keyboard focus, and Shift+Tab leaves the file picker's box. Title bars are groups named after their window, and the buttons on downloads and notifications say which one they act on.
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
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- 3ff14b3: The agents panel's Take over and Give back buttons keep their label on one line beside a long window title.
- 18f4439: The component library's `useApps` is now `useAppNames`, from `@domicile-desktop/sdk-component-library/useAppNames`.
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
- Updated dependencies [607d9cb]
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
- Updated dependencies [dcd750d]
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
- Updated dependencies [6e014aa]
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
- Updated dependencies [d529513]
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
- Updated dependencies [c7b527c]
- Updated dependencies [b9abd20]
- Updated dependencies [ec55770]
- Updated dependencies [014cd90]
- Updated dependencies [968f8a2]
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
- Updated dependencies [9e97085]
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
- Updated dependencies [2ac436e]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [6ab65f6]
- Updated dependencies [9d95c3f]
- Updated dependencies [47c56ec]
- Updated dependencies [11f0869]
- Updated dependencies [8231489]
- Updated dependencies [d984e8c]
- Updated dependencies [abaae39]
- Updated dependencies [afdb44a]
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
- Updated dependencies [dd97531]
- Updated dependencies [d1cd0a1]
- Updated dependencies [f934fff]
- Updated dependencies [12b97e0]
- Updated dependencies [b2984a2]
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
- Updated dependencies [9032149]
- Updated dependencies [3cc9d3d]
- Updated dependencies [0f3235c]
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
- Updated dependencies [6925f52]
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
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/manganese-portal-dialog@1.0.0

## 1.2.0

### Minor Changes

- 86c57d9: An agent let reach the entire desktop can be remembered, and comes in without asking from then on. A running agent's reach can be changed from the bar, and Settings › Agents lists every agent connected or remembered, to stop or forget. `domicile list-agents`, `stop-agent` and `forget-agent` do the same. The SDK adds `PortalAnswer.Agent(reach, remember)`, `PortalAnswer.Change()`, the dialog's `current` and `remembered`, `portals.changeAgent`, `portals.agents` and `portals.forgetAgent`; `AgentDialog` draws the Remember switch and the change dialog, and the capturing indicator and Manganese's bar a Change button.
- 7921005: Agents in control are their own bar item, `Agents` from `@domicile-desktop/manganese-bar-module-sharing/agents`, apart from the sharing indicator. The default bar puts it right after sharing.
- 0c6e2df: The bar shows one agents pill for every session, with a count and a panel that lists each session and a **Stop all** button.
- b95da52: An agent asks before it drives the desktop. `domicile mcp`'s first tool call runs `domicile agent`, which puts an `agent` dialog to the shell: the entire desktop, or only the windows the user checks. Every tool call after is checked against the answer, and the agent is listed as an `agent` capturing session, with what it did last, until it disconnects or the user stops it. The SDK parses them as `PortalKind.Agent`, `PortalAnswer.Agent` and `CapturingKind.Agent`; `<PortalDialogs />` draws the dialog and takes `omitAgents`; Manganese's bar shows each agent as a violet pill with a Stop button.

### Patch Changes

- Updated dependencies [6f4cabd]
- Updated dependencies [02fe478]
- Updated dependencies [b7d85c0]
- Updated dependencies [7680c50]
- Updated dependencies [9478a19]
- Updated dependencies [87ac040]
- Updated dependencies [394ecc7]
- Updated dependencies [8f74f44]
- Updated dependencies [d3978bb]
- Updated dependencies [2794947]
- Updated dependencies [0e71fa1]
- Updated dependencies [d194a0d]
- Updated dependencies [ce56535]
- Updated dependencies [f5fbd04]
- Updated dependencies [4acd3cd]
- Updated dependencies [d0fbc5b]
- Updated dependencies [3977a25]
- Updated dependencies [03dcccf]
- Updated dependencies [996cc29]
- Updated dependencies [5ef4689]
- Updated dependencies [3e37020]
- Updated dependencies [2a1913f]
- Updated dependencies [cd75f9a]
- Updated dependencies [d2a68f5]
- Updated dependencies [c454256]
- Updated dependencies [09a3ad4]
- Updated dependencies [3bdac3b]
- Updated dependencies [f268f2d]
- Updated dependencies [fb07c3f]
- Updated dependencies [24b88fb]
- Updated dependencies [81215c5]
- Updated dependencies [728d513]
- Updated dependencies [d566f68]
- Updated dependencies [86c57d9]
- Updated dependencies [057faa5]
- Updated dependencies [51a769e]
- Updated dependencies [52e71af]
- Updated dependencies [5a70826]
- Updated dependencies [dba9a81]
- Updated dependencies [5c11ddc]
- Updated dependencies [8c477cc]
- Updated dependencies [382819f]
- Updated dependencies [befeb71]
- Updated dependencies [4a4f057]
- Updated dependencies [5b3650f]
- Updated dependencies [ebfad4b]
- Updated dependencies [2bf4b1b]
- Updated dependencies [1cbbfb5]
- Updated dependencies [adb0ef5]
- Updated dependencies [5a896a8]
- Updated dependencies [28238ca]
- Updated dependencies [69247ca]
- Updated dependencies [4799f21]
- Updated dependencies [94e5909]
- Updated dependencies [bc8db8f]
- Updated dependencies [e821d1f]
- Updated dependencies [46d7737]
- Updated dependencies [8ff882e]
- Updated dependencies [14704ae]
- Updated dependencies [0a4d218]
- Updated dependencies [3600d3b]
- Updated dependencies [9c805c4]
- Updated dependencies [9bd54ab]
- Updated dependencies [a2cab16]
- Updated dependencies [d6373e3]
- Updated dependencies [09be8b7]
- Updated dependencies [dabcc0c]
- Updated dependencies [da632d6]
- Updated dependencies [85ad296]
- Updated dependencies [539ce11]
- Updated dependencies [e4f3394]
- Updated dependencies [e7b707c]
- Updated dependencies [8a2777f]
- Updated dependencies [756c1bd]
- Updated dependencies [133ce8a]
- Updated dependencies [b95da52]
- Updated dependencies [9478a19]
- Updated dependencies [a85afe8]
- Updated dependencies [25522ef]
- Updated dependencies [19cc2c5]
- Updated dependencies [a5ade39]
- Updated dependencies [5315b06]
- Updated dependencies [5fe0d76]
- Updated dependencies [6e41263]
- Updated dependencies [dec9fc2]
- Updated dependencies [6aad1fa]
  - @domicile-desktop/component-library@2.2.0
  - @domicile-desktop/sdk@3.0.0
  - @domicile-desktop/react@0.2.0
  - @domicile-desktop/manganese-host@2.0.3

## 1.1.2

### Patch Changes

- Updated dependencies [f9bbf5d]
- Updated dependencies [c664ef4]
- Updated dependencies [1af639c]
- Updated dependencies [eba7d0d]
- Updated dependencies [62ccd23]
- Updated dependencies [af7415e]
- Updated dependencies [bb1e4cb]
- Updated dependencies [c1988f7]
- Updated dependencies [d69b2f4]
- Updated dependencies [e81703a]
- Updated dependencies [8eaae53]
- Updated dependencies [f592184]
- Updated dependencies [18413ff]
- Updated dependencies [69fe0d8]
- Updated dependencies [3d22f74]
- Updated dependencies [a354497]
- Updated dependencies [75708d7]
- Updated dependencies [9246b97]
- Updated dependencies [50318b4]
- Updated dependencies [cdb3534]
- Updated dependencies [eeb9468]
  - @domicile-desktop/component-library@2.1.0
  - @domicile-desktop/sdk@2.2.0
  - @domicile-desktop/manganese-host@2.0.2
  - @domicile-desktop/react@0.1.2

## 1.1.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-host@2.0.1
  - @domicile-desktop/react@0.1.1

## 1.1.0

### Minor Changes

- ee63a45: The top bar's sharing indicator says what is shared. It is a red "Sharing screen" pill, and its panel lists each source by name with what of it is shared: a window with its application, a screen by make and model, all screens, or part of a screen with its size. A region covering one whole screen is listed as that screen, and one covering every screen as all of them, instead of "Region". `Captured` carries a window's app id, a monitor's description, the monitor a region is on, and a new `Desk` kind.

### Patch Changes

- 923e65b: Top bar tooltips are design-system tooltips: a frosted pill under the item that stays on its screen. `Tooltip` takes a `tone`, and `Popover` takes a `tooltip` for its trigger.
- ab2d2f0: The engine hands `Shell` the typed `Domicile` and an app's `main` the `AppDomicile`, built by the SDK's layer, which the engine bundles. Shells and apps no longer call `desktop()`/`appDesktop()`. The SDK drops `system()`, the portal watch helpers and `./appearance` from its public API; use the `Domicile` namespaces.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- c15ba93: Shells and manganese packages take the typed `Domicile` instead of the raw host. `PortalDialogs` takes `domicile` (no more `host`/`desktopOf`), `usePortalWallpaper` and manganese-host's helpers take `Domicile` slices, and the SDK's `bindKeys`, `fireGlobalShortcuts`, `watchShellOptions` and `casting` take namespaces. Adds `portals.fireShortcut`.
- 2fe5852: Everything that took `system(domicile)` takes `desktop(domicile)`, or the namespace it calls.
  
  - SDK: `keyboard.keymaps` and `keyboard.selectKeymap`. `watchMenu`, `readIconTheme`, `watchIconTheme` and `previewFile` take `{ dbus }` or `{ files }`. `MenuSystem`, `IconThemeSystem` and `PreviewSystem` are `MenuDesktop`, `IconThemeDesktop` and `PreviewDesktop`.
  - system-apps: functions take `AppsDesktop` (`./apps-desktop`). `./fake-system`'s `fakeSystem` is `./fake-desktop`'s `fakeDesktop`.
  - component-library: `AppChooser`'s `system` prop is `domicile`; `PortalDialogs`' `systemOf` is `desktopOf`, and its `host` is a whole `DomicileHost`; `systemFolders` is `desktopFolders`, over `domicile.files`; `usePictureUrl` and `useApps` take `domicile.files` and `AppsDesktop`.
- 9fd298a: The screen share picker offers browser windows, streaming the page alone, and previews each source on the desk. The screenshot picker shows the same preview tiles.
- 1971d87: React hooks for system state. Each `system-*` package has a `/react` with hooks and one watch per desktop: `useBattery`, `useBluetooth`, `useNetwork`, `useWifi`, `useAudio` and more. `@domicile-desktop/react` gains the shared watches (`sharedWatch`, `perDesktop`, `useSharedWatch`, `useDeskWatch`, `watchPresence`). manganese-host's `domicile-context`, `per-host`, `shared-watch`, `useSharedWatch` and `watch-presence` move there, and manganese uses `<DomicileProvider>`.
- 44f23d6: The top bar is easier to read: the clock is larger, workspaces are numbers with the current one on a lit square instead of a white disc, and bar buttons light up as rounded squares like the rest of the desktop.
- Updated dependencies [bafd922]
- Updated dependencies [fe90bca]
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
- Updated dependencies [d3a65c5]
- Updated dependencies [eca2588]
- Updated dependencies [f15f43a]
- Updated dependencies [7c8d9e2]
- Updated dependencies [fc3ee2f]
- Updated dependencies [9d0934e]
- Updated dependencies [a9a62e8]
- Updated dependencies [fa78a81]
- Updated dependencies [509f948]
- Updated dependencies [a2ee8ea]
- Updated dependencies [22844b3]
- Updated dependencies [c80cd2a]
- Updated dependencies [c03a44b]
- Updated dependencies [9fe15f8]
- Updated dependencies [f71cc09]
- Updated dependencies [aeb6f92]
- Updated dependencies [40f5af3]
- Updated dependencies [ab2d2f0]
- Updated dependencies [17064a7]
- Updated dependencies [a88ce23]
- Updated dependencies [ecd3fba]
- Updated dependencies [0e8c788]
- Updated dependencies [62a671f]
- Updated dependencies [a1569c6]
- Updated dependencies [6fecbbd]
- Updated dependencies [258d9aa]
- Updated dependencies [d9f5353]
- Updated dependencies [fb9e591]
- Updated dependencies [14e6071]
- Updated dependencies [56e1c22]
- Updated dependencies [98d378e]
- Updated dependencies [54472b5]
- Updated dependencies [e42226f]
- Updated dependencies [506b12f]
- Updated dependencies [00e5da2]
- Updated dependencies [75b9403]
- Updated dependencies [3f7e261]
- Updated dependencies [b49fa3a]
- Updated dependencies [35b8470]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [2d2289b]
- Updated dependencies [7a29c8f]
- Updated dependencies [4967b5d]
- Updated dependencies [be59aae]
- Updated dependencies [a999398]
- Updated dependencies [9d4a876]
- Updated dependencies [44d0983]
- Updated dependencies [7ac9e00]
- Updated dependencies [6825067]
- Updated dependencies [cd02e0e]
- Updated dependencies [840418d]
- Updated dependencies [7aa450b]
- Updated dependencies [57b5b1f]
- Updated dependencies [b2c6fd5]
- Updated dependencies [a472a59]
- Updated dependencies [93f015d]
- Updated dependencies [b85d9bb]
- Updated dependencies [01b9340]
- Updated dependencies [fccc784]
- Updated dependencies [2bf4b18]
- Updated dependencies [e1205bb]
- Updated dependencies [40d7378]
- Updated dependencies [670713c]
- Updated dependencies [e7cbd52]
- Updated dependencies [8bc5b85]
- Updated dependencies [4ee2c21]
- Updated dependencies [3146073]
- Updated dependencies [bbf849b]
- Updated dependencies [e83ec4a]
- Updated dependencies [7a786a4]
- Updated dependencies [4759ab2]
- Updated dependencies [3bb9bd5]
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
- Updated dependencies [75799a0]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [c4fe915]
- Updated dependencies [b1041f8]
- Updated dependencies [20a1fc5]
- Updated dependencies [065ff4b]
- Updated dependencies [1e2aeca]
- Updated dependencies [b39d80e]
- Updated dependencies [21b82af]
- Updated dependencies [427c184]
- Updated dependencies [ee63a45]
- Updated dependencies [66bfb0d]
- Updated dependencies [5a6a4fc]
- Updated dependencies [25b9bd3]
- Updated dependencies [113dabe]
- Updated dependencies [0bd0d2a]
- Updated dependencies [d9f5353]
- Updated dependencies [1971d87]
- Updated dependencies [b741b92]
- Updated dependencies [570e7bb]
- Updated dependencies [2edc3c1]
- Updated dependencies [b241f68]
- Updated dependencies [5d2376e]
- Updated dependencies [6c3db42]
- Updated dependencies [9c89f16]
- Updated dependencies [ca86667]
- Updated dependencies [0c58b28]
- Updated dependencies [ee1cc17]
- Updated dependencies [eb6b52a]
- Updated dependencies [63728a9]
  - @domicile-desktop/component-library@2.0.0
  - @domicile-desktop/sdk@2.0.0
  - @domicile-desktop/manganese-host@2.0.0
  - @domicile-desktop/react@0.1.0

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/manganese-host@1.0.0
  - @domicile-desktop/sdk@1.0.0
