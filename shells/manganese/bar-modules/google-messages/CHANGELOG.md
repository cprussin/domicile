# @domicile-desktop/manganese-bar-module-google-messages

## 1.1.0

### Minor Changes

- 2285afe: A `<webview>`'s `nextMatchCount(selector, count)` and
  `browser.nextMatchCount(id, selector, count)` answer how many elements match
  once that is no longer `count`, heard by a MutationObserver in the page rather
  than read on a timer.
  The Google Messages item and inbox follow their unread count with it instead
  of reading it every 5 seconds, and `Inbox.Window`'s `countUnread` gets
  `nextMatchCount`.

### Patch Changes

- b9abd20: Popovers grow no taller than the room on their screen and scroll the rest, so bar panels with many rows stay on a small screen.
- e33f628: The bar's buttons share one `barButton` Panda pattern, from `@domicile-desktop/manganese-bar/panda-preset`. A package whose CSS a shell emits can take its Panda config from `packagePandaConfig` in `@domicile-desktop/sdk-component-library/panda-package-config`.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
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
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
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
- Updated dependencies [b2984a2]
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
- Updated dependencies [9e97085]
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
- Updated dependencies [c7b527c]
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
- Updated dependencies [d529513]
- Updated dependencies [bf4e447]
- Updated dependencies [089b085]
- Updated dependencies [9032149]
- Updated dependencies [8fa0909]
- Updated dependencies [75e8028]
- Updated dependencies [0bf1cdc]
- Updated dependencies [2ac436e]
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
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/manganese-bar@1.2.0
  - @domicile-desktop/manganese-page-requests@1.3.1

## 1.0.3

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
- Updated dependencies [f268f2d]
- Updated dependencies [5fe0d76]
- Updated dependencies [6e41263]
- Updated dependencies [dec9fc2]
- Updated dependencies [6aad1fa]
  - @domicile-desktop/component-library@2.2.0
  - @domicile-desktop/manganese-page-requests@1.3.0
  - @domicile-desktop/sdk@3.0.0
  - @domicile-desktop/react@0.2.0
  - @domicile-desktop/manganese-bar@1.1.3
  - @domicile-desktop/manganese-host@2.0.3

## 1.0.2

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
  - @domicile-desktop/manganese-page-requests@1.2.0
  - @domicile-desktop/manganese-bar@1.1.2
  - @domicile-desktop/manganese-host@2.0.2
  - @domicile-desktop/react@0.1.2

## 1.0.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-host@2.0.1
  - @domicile-desktop/manganese-page-requests@1.1.1
  - @domicile-desktop/react@0.1.1
  - @domicile-desktop/manganese-bar@1.1.1

## 1.0.0

### Major Changes

- b49fa3a: Add a Google Messages bar item: Messages for web in a panel, with a count of its new messages. Popovers can stay mounted while closed and open from triggers on other bars, and a bar item's panel can keep the keyboard.

### Minor Changes

- a113605: Inboxes open as app windows instead of a page in the notifications drawer. Messages is one window that keeps running in the background: closing it hides it. Each Gmail account has one window, reused by its inbox row, its bar counter and its new-mail notifications. `Inbox.Page` is replaced by `Inbox.Window`, and an inbox's `launcherName` adds a launcher entry that opens its window.
- be59aae: Inboxes in the notification drawer: `runManganese({ inboxes })` lists inboxes above the notifications, and their unread conversations count toward the bell. An inbox is plain data (`Inbox.Watched` or `Inbox.Page`, from `@domicile-desktop/manganese-notifications/inbox`). New packages `@domicile-desktop/manganese-inbox-gmail` (`gmailInbox`) and `@domicile-desktop/manganese-inbox-google-messages` (`messagesInbox`, which opens in the drawer, widened, with a back button). The Gmail and Google Messages bar items stay, and export what the inboxes share. `SlideOver` gains `keepMounted`, `onBack` and `wide`.

### Patch Changes

- 77fd631: A bar button stays lit while the panel it opened is open. New `fillOverPhoto` color and `_hoverOrOpen` condition.
- f71cc09: The Downloads bar item's panel opens by itself as a download starts, on the screen with the keyboard, and stays until dismissed. Removed downloads slide out as cleared notifications do. As the last download finishes, the item eases from its percent to a check and "Done", then back to its icon. Opening a file no app opens says so, in the downloads panel and in the launcher, instead of doing nothing.
  
  - `LeavingRow` and `useLeavingRows` (component library) hold the notification drawer's arrive and leave motion; `ListRow` takes it as `motion`.
  - `Bar` has `popsUp`: whether an item may open its panel by itself.
  - `opens` and `nothingOpens` (`@domicile-desktop/system-apps/opens`) ask `domicile open --which` before opening a file.
  - `Launcher` takes `opens`.
- 3f7e261: Gmail's unread count is a badge on the item's end corner, like Messages and the notification bell; the item shows the inbox total. The badge is the new `CountBadge` component, which Messages and the bell now share. Messages caps its badge at "9+" and pops it in, as the bell does.
- 9f441cd: Show Messages' notifications and count them. The page loads in the user's own storage, since Chromium denies notifications to a page in a partition. Pair it again once.
- 2b1b80f: Reload Messages when the network comes back, so a page loaded offline recovers.
- 4856cc9: The Messages bar item is round like the bar's other icon buttons, with its count in a corner badge.
- 35b8470: The Google Messages item counts unread conversations read from the page, including ones that were unread before the desktop started, rather than counting its notifications. `<webview>` gains `countMatches(selector)`, which counts the elements in its page that match a CSS selector.
- 7a29c8f: Icons in the bar, quick settings and level notices move when their state changes or they are pointed at: the bell swings, Wi-Fi arcs fill out, Bluetooth dots slide out, speaker waves pulse, a slash draws across what is off, the dark mode sun turns to a moon, and more. New `Animated*Icon` components and `_controlHover` / `_controlActive` conditions in the component library. The notifications bar item no longer exports a Panda preset.
- c15ba93: Shells and manganese packages take the typed `Domicile` instead of the raw host. `PortalDialogs` takes `domicile` (no more `host`/`desktopOf`), `usePortalWallpaper` and manganese-host's helpers take `Domicile` slices, and the SDK's `bindKeys`, `fireGlobalShortcuts`, `watchShellOptions` and `casting` take namespaces. Adds `portals.fireShortcut`.
- 1971d87: React hooks for system state. Each `system-*` package has a `/react` with hooks and one watch per desktop: `useBattery`, `useBluetooth`, `useNetwork`, `useWifi`, `useAudio` and more. `@domicile-desktop/react` gains the shared watches (`sharedWatch`, `perDesktop`, `useSharedWatch`, `useDeskWatch`, `watchPresence`). manganese-host's `domicile-context`, `per-host`, `shared-watch`, `useSharedWatch` and `watch-presence` move there, and manganese uses `<DomicileProvider>`.
- 44f23d6: The top bar is easier to read: the clock is larger, workspaces are numbers with the current one on a lit square instead of a white disc, and bar buttons light up as rounded squares like the rest of the desktop.
- Updated dependencies [bafd922]
- Updated dependencies [fe90bca]
- Updated dependencies [77fd631]
- Updated dependencies [9e60e1e]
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
  - @domicile-desktop/manganese-bar@1.1.0
  - @domicile-desktop/manganese-host@2.0.0
  - @domicile-desktop/react@0.1.0
  - @domicile-desktop/manganese-page-requests@1.1.0
