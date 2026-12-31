# @domicile-desktop/react

## 1.0.0

### Major Changes

- 9e97085: `files.watchDevices(subsystems)` hears the kernel's device changes (netlink
  uevents, and link changes for `net`). The hardware and network-interface
  watches reread `/sys` only on a change instead of every 5-10 seconds.
  `sdk-react`'s `watchPresence` is replaced by `followDevices`;
  `watchInterfaces` no longer takes an interval.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
- c7b527c: A shell chooses its portal dialogs. `PortalDialogs` takes `dialogs`, a
  component per `PortalKind` typed by `PortalDialogProps<K>` from
  `@domicile-desktop/manganese-portal-dialog/portal-dialog-props`, and draws
  manganese's for the kinds left out. Each dialog package exports its dialog in
  that shape (`AccessPortalDialog`, `ScreenCastPortalDialog`, …).
  `usePortalRequests(domicile)` in `@domicile-desktop/sdk-react/portals` takes the
  desktop and lists the open requests, each with its own `answer`; it is empty
  before the first push. `DialogDesktop` moved from
  `@domicile-desktop/manganese-portal-dialogs` to `portal-dialog-props`.

### Minor Changes

- 4809bee: Shells see agents' seats: `domicile.seats` lists each agent seat (name, pointer, focused window, held and taken windows) and takes a window from an agent or gives it back, and each window's `heldBy` names the agent seat holding it. `useSeats()` follows the list in React. A window the user takes from an agent stays theirs until given back.
- f10bcbf: `FakeDesktop` (`@domicile-desktop/sdk/fake-desktop`) is a desktop for a shell's tests with every name as it is on `domicile`. It answers calls, such as `apps.installed`, with what the test says.
- 0317ce5: Pointer lock and confinement come with the SDK. `followPointerLock`,
  `lockFor` (`@domicile-desktop/sdk/pointer-lock`) and `confinementAsk`,
  `confinementBoxes` (`@domicile-desktop/sdk/pointer-confinement`) grant them to
  the window with the keyboard, whose client asked. `usePointerLock` and
  `usePointerConfinement` are in `@domicile-desktop/sdk-react/pointer-lock` and
  `@domicile-desktop/sdk-react/pointer-confinement`;
  `@domicile-desktop/manganese-window-management/usePointerLock` is gone. The
  simple shell locks and confines the pointer for games and VM viewers.
- 9e7b2b6: `FakeDomicileHost` (`@domicile-desktop/sdk/fake-host`) is gone, and `<FakeDomicile>` takes only a `FakeDesktop`: use `@domicile-desktop/sdk/fake-desktop`. `@domicile-desktop/system-backlight`'s `answerSystemCalls` is `answerBacklight`.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- d1cd0a1: `mount` throws what its component throws while first drawn, so `domicile load-shell` prints it and goes back to the shell before.

### Patch Changes

- a2bf607: `domicile dev` keeps updating a page left open past 30 seconds, after an edit
  to its `.env`, and once an edit that broke its entry is fixed. A built shell finds
  the images and fonts its CSS names, loads modules with their own CSS late, and
  has a source map with the right lines. The builder takes packages from every
  dependency group, follows the imports Vite does, and rebuilds when a file a
  stylesheet or worker URL names changes.
  
  `Field`'s error no longer takes focus from its control, a disabled or
  read-only `Input` and `Textarea` can't be cleared, `Menu` takes mnemonics,
  `Switch` labels the `id` it is given, and `Autocomplete` takes a
  `defaultValue`.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 0a21903: The packages load in Node and type-check under TypeScript's `nodenext`: their
  imports name each file in full, and `sdk-vite` ships JavaScript. Vite and Vitest
  work under Node, not only Bun.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 9e97085: A menu an agent opens in a window you can't see, such as a dropdown on another workspace, no longer shows on your screen. Shells mark such a page `<webview unseen>`, and the engine draws none of its popups.
- dfd68de: The icon theme, windows' and menus' icons and Miracast TVs are read again when the desktop unlocks. A page loaded while locked kept `hicolor` icons and listed no TVs until a reload, and a TV list that changed while locked stayed empty.
  
  `watchAcrossLocks` is in `@domicile-desktop/sdk/desktop/session`; `@domicile-desktop/system-network/across-locks` still exports it. `followIconTheme` and `miracastCast` also take the desktop's `session`.
- afdb44a: `useRequests` follows the last request of a key: an earlier one no longer ends its progress or leaves a refusal after it succeeds.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 3d00b21: `HTMLAppElement` has `frame`, and `<app frame>` takes the number `DomicileWindow.frame` is.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- Updated dependencies [b166eff]
- Updated dependencies [b204582]
- Updated dependencies [28da570]
- Updated dependencies [e8f1f41]
- Updated dependencies [014cd90]
- Updated dependencies [4809bee]
- Updated dependencies [0e036c0]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [79d8d48]
- Updated dependencies [786360e]
- Updated dependencies [1726356]
- Updated dependencies [014cd90]
- Updated dependencies [a600e5f]
- Updated dependencies [432551b]
- Updated dependencies [2a2328a]
- Updated dependencies [aaea8da]
- Updated dependencies [0e17f91]
- Updated dependencies [9e97085]
- Updated dependencies [e6e624b]
- Updated dependencies [965e277]
- Updated dependencies [07fbb13]
- Updated dependencies [8635664]
- Updated dependencies [962d6ae]
- Updated dependencies [2243710]
- Updated dependencies [71aa7cc]
- Updated dependencies [59fc4d9]
- Updated dependencies [2af23a9]
- Updated dependencies [014cd90]
- Updated dependencies [f10bcbf]
- Updated dependencies [c0ef8aa]
- Updated dependencies [6dd0c95]
- Updated dependencies [c76af17]
- Updated dependencies [d1859af]
- Updated dependencies [3415e55]
- Updated dependencies [7a54c77]
- Updated dependencies [b61deb5]
- Updated dependencies [8fa0909]
- Updated dependencies [dfd68de]
- Updated dependencies [2285afe]
- Updated dependencies [0dce021]
- Updated dependencies [e8f1f41]
- Updated dependencies [34f4903]
- Updated dependencies [b34ed91]
- Updated dependencies [fc566f5]
- Updated dependencies [c8a08d4]
- Updated dependencies [c0d8052]
- Updated dependencies [a5ed5c5]
- Updated dependencies [7e55522]
- Updated dependencies [2af23a9]
- Updated dependencies [f9a241c]
- Updated dependencies [2af23a9]
- Updated dependencies [90e1c93]
- Updated dependencies [0e521a4]
- Updated dependencies [0a21903]
- Updated dependencies [395b9ed]
- Updated dependencies [bd6ceb4]
- Updated dependencies [8fa0909]
- Updated dependencies [c9c4826]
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
- Updated dependencies [c7b527c]
- Updated dependencies [40a7dab]
- Updated dependencies [e011b27]
- Updated dependencies [2c43780]
- Updated dependencies [78733ca]
- Updated dependencies [985afe5]
- Updated dependencies [ee26dd2]
- Updated dependencies [24f66a6]
- Updated dependencies [00a880a]
- Updated dependencies [7867395]
- Updated dependencies [44f5935]
- Updated dependencies [014cd90]
- Updated dependencies [ec55770]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [bf2bb87]
- Updated dependencies [a58dc45]
- Updated dependencies [56c09d7]
- Updated dependencies [082ddd7]
- Updated dependencies [343876f]
- Updated dependencies [330a48e]
- Updated dependencies [9e7b2b6]
- Updated dependencies [014cd90]
- Updated dependencies [91fdd54]
- Updated dependencies [2759ed8]
- Updated dependencies [bb1ebae]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [e1b32d7]
- Updated dependencies [c281842]
- Updated dependencies [dfd68de]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [d984e8c]
- Updated dependencies [abaae39]
- Updated dependencies [3e5a295]
- Updated dependencies [6dd0c95]
- Updated dependencies [737071c]
- Updated dependencies [014cd90]
- Updated dependencies [c62c1b2]
- Updated dependencies [2af23a9]
- Updated dependencies [8de878a]
- Updated dependencies [014cd90]
- Updated dependencies [5aa6c72]
- Updated dependencies [089b085]
- Updated dependencies [b977b8a]
- Updated dependencies [90e1c93]
- Updated dependencies [76a52f9]
- Updated dependencies [ada1d03]
- Updated dependencies [12b97e0]
- Updated dependencies [0f3235c]
- Updated dependencies [7839ab1]
- Updated dependencies [75e8028]
- Updated dependencies [7a54c77]
- Updated dependencies [e3d7275]
- Updated dependencies [014cd90]
- Updated dependencies [2af23a9]
- Updated dependencies [3e5e3ff]
- Updated dependencies [d844b7e]
- Updated dependencies [0d2c667]
- Updated dependencies [3cc9d3d]
- Updated dependencies [be671b8]
- Updated dependencies [68fe399]
- Updated dependencies [96b06ae]
- Updated dependencies [851be50]
- Updated dependencies [2af23a9]
- Updated dependencies [5360822]
- Updated dependencies [ebfa98f]
- Updated dependencies [55d3d53]
- Updated dependencies [cd7e775]
- Updated dependencies [014cd90]
- Updated dependencies [a584760]
- Updated dependencies [aecbd9d]
- Updated dependencies [3d00b21]
- Updated dependencies [cc0a855]
- Updated dependencies [4c5811c]
- Updated dependencies [d529513]
- Updated dependencies [836230d]
  - @domicile-desktop/sdk@4.0.0

## 0.2.0

### Minor Changes

- cd75f9a: Picture-in-picture video works: a video's picture-in-picture button, or a site's, floats the video over your windows in the corner of its screen. Drag it to move it, drag an edge to resize it, and point at it for play, pause, track, back-to-tab and close controls. Shells list the videos in `domicile.pictureInPicture` and show one with `<app picture-in-picture="id">`.
- befeb71: Gmail and Messages inboxes, the Gmail bar module and launcher bookmarks take a `profile`, the browser profile they open in, so two Gmail accounts can live in two profiles. A site's app window is now in a browser profile, its site's by default, and `domicile open --app --profile <id>`, `browser.openApp(url, { profile })` and `browser.fetch(url, { profile })` pick one.

### Patch Changes

- Updated dependencies [7680c50]
- Updated dependencies [9478a19]
- Updated dependencies [87ac040]
- Updated dependencies [394ecc7]
- Updated dependencies [8f74f44]
- Updated dependencies [d3978bb]
- Updated dependencies [2794947]
- Updated dependencies [0e71fa1]
- Updated dependencies [f5fbd04]
- Updated dependencies [4acd3cd]
- Updated dependencies [d0fbc5b]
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
- Updated dependencies [d566f68]
- Updated dependencies [86c57d9]
- Updated dependencies [057faa5]
- Updated dependencies [51a769e]
- Updated dependencies [52e71af]
- Updated dependencies [5a70826]
- Updated dependencies [5c11ddc]
- Updated dependencies [8c477cc]
- Updated dependencies [382819f]
- Updated dependencies [befeb71]
- Updated dependencies [4a4f057]
- Updated dependencies [ebfad4b]
- Updated dependencies [5a896a8]
- Updated dependencies [69247ca]
- Updated dependencies [94e5909]
- Updated dependencies [bc8db8f]
- Updated dependencies [e821d1f]
- Updated dependencies [46d7737]
- Updated dependencies [8ff882e]
- Updated dependencies [0a4d218]
- Updated dependencies [9c805c4]
- Updated dependencies [9bd54ab]
- Updated dependencies [a2cab16]
- Updated dependencies [d6373e3]
- Updated dependencies [09be8b7]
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
- Updated dependencies [6e41263]
- Updated dependencies [dec9fc2]
- Updated dependencies [6aad1fa]
  - @domicile-desktop/sdk@3.0.0

## 0.1.2

### Patch Changes

- Updated dependencies [c664ef4]
- Updated dependencies [1af639c]
- Updated dependencies [eba7d0d]
- Updated dependencies [af7415e]
- Updated dependencies [bb1e4cb]
- Updated dependencies [d69b2f4]
- Updated dependencies [8eaae53]
- Updated dependencies [f592184]
- Updated dependencies [18413ff]
- Updated dependencies [69fe0d8]
- Updated dependencies [a354497]
- Updated dependencies [9246b97]
- Updated dependencies [cdb3534]
  - @domicile-desktop/sdk@2.2.0

## 0.1.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0

## 0.1.0

### Minor Changes

- c03a44b: New `@domicile-desktop/react`: `mount(App)` makes a shell's `Shell` or an app's `main`; `<DomicileProvider>`, `useDomicile`, `useAppDomicile`, `useWatch`, hooks for windows, displays, appearance, session and portals, and `<FakeDomicile>` for tests. The simple shell and the History and Settings apps mount with it.
- 01b9340: `<NestedShell shell>` (`@domicile-desktop/react/nested-shell`) runs another shell inside this one, on the same desktop.
- 1971d87: React hooks for system state. Each `system-*` package has a `/react` with hooks and one watch per desktop: `useBattery`, `useBluetooth`, `useNetwork`, `useWifi`, `useAudio` and more. `@domicile-desktop/react` gains the shared watches (`sharedWatch`, `perDesktop`, `useSharedWatch`, `useDeskWatch`, `watchPresence`). manganese-host's `domicile-context`, `per-host`, `shared-watch`, `useSharedWatch` and `watch-presence` move there, and manganese uses `<DomicileProvider>`.

### Patch Changes

- 22844b3: Docs audit: Wayland-only app support and the apps we check, the config schema served from domicile-desktop.com, locking in a `nix run` trial, portal requests a shell must answer, a complete packaging example, GPU troubleshooting for users, a NixOS flake example, differences from Chrome, and contributor-only sections labeled in the package references.
- ae7874c: `@domicile-desktop/react/elements` types the engine's `<app>` and `<webview>` in JSX, so a React shell writes `<app app-id={…} />` without declaring it.
- Updated dependencies [fe90bca]
- Updated dependencies [3980a9a]
- Updated dependencies [66d220b]
- Updated dependencies [d3a65c5]
- Updated dependencies [eca2588]
- Updated dependencies [22844b3]
- Updated dependencies [9fe15f8]
- Updated dependencies [40f5af3]
- Updated dependencies [ab2d2f0]
- Updated dependencies [17064a7]
- Updated dependencies [a88ce23]
- Updated dependencies [ecd3fba]
- Updated dependencies [0e8c788]
- Updated dependencies [62a671f]
- Updated dependencies [56e1c22]
- Updated dependencies [98d378e]
- Updated dependencies [e42226f]
- Updated dependencies [35b8470]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [a999398]
- Updated dependencies [9d4a876]
- Updated dependencies [44d0983]
- Updated dependencies [57b5b1f]
- Updated dependencies [b2c6fd5]
- Updated dependencies [93f015d]
- Updated dependencies [b85d9bb]
- Updated dependencies [fccc784]
- Updated dependencies [2bf4b18]
- Updated dependencies [3146073]
- Updated dependencies [bbf849b]
- Updated dependencies [3bb9bd5]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [52a1d65]
- Updated dependencies [3e5b976]
- Updated dependencies [75799a0]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [b1041f8]
- Updated dependencies [20a1fc5]
- Updated dependencies [ee63a45]
- Updated dependencies [66bfb0d]
- Updated dependencies [d9f5353]
- Updated dependencies [6c3db42]
- Updated dependencies [9c89f16]
- Updated dependencies [ca86667]
- Updated dependencies [0c58b28]
- Updated dependencies [ee1cc17]
- Updated dependencies [eb6b52a]
  - @domicile-desktop/sdk@2.0.0
