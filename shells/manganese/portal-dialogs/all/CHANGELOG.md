# @domicile-desktop/manganese-portal-dialogs

## 1.0.0

### Major Changes

- c7b527c: A shell chooses its portal dialogs. `PortalDialogs` takes `dialogs`, a
  component per `PortalKind` typed by `PortalDialogProps<K>` from
  `@domicile-desktop/manganese-portal-dialog/portal-dialog-props`, and draws
  manganese's for the kinds left out. Each dialog package exports its dialog in
  that shape (`AccessPortalDialog`, `ScreenCastPortalDialog`, …).
  `usePortalRequests(domicile)` in `@domicile-desktop/sdk-react/portals` takes the
  desktop and lists the open requests, each with its own `answer`; it is empty
  before the first push. `DialogDesktop` moved from
  `@domicile-desktop/manganese-portal-dialogs` to `portal-dialog-props`.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.

### Minor Changes

- 7867395: Screen Record records a microphone: the default one or one by name, mixed into the sound or on its own track, picked in "Record your screen" and remembered for the next recording.

### Patch Changes

- f5eb2a5: The agent dialog's "Entire desktop" is now **Full control**. While it is
  picked, a red warning says it hands the agent the computer, and the button
  reads **Give full control**. The bar, the capturing list and Settings › Agents
  say "full control" too.
- aee310e: An app that asks for something while the desktop is locked shows its name and icon, and the apps or picture it offers, once you unlock. `PortalDialogs` holds a new question back until the unlock. `useApps` reads again on unlock, and its desktop now needs `session`.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 492ef41: The launcher, clipboard and dialogs stay on the monitor they opened on and leave the others usable, and the screenshot picker covers every monitor. `PinnedDialog` keeps a `ModalDialog` on its screen, and `ModalDialog` takes `wide`.
- Updated dependencies [894d8e4]
- Updated dependencies [90e1c93]
- Updated dependencies [8fa0909]
- Updated dependencies [785ce77]
- Updated dependencies [cc0a855]
- Updated dependencies [8635664]
- Updated dependencies [f934fff]
- Updated dependencies [20fe2b7]
- Updated dependencies [395b9ed]
- Updated dependencies [83d6c24]
- Updated dependencies [8530c04]
- Updated dependencies [0ba7b37]
- Updated dependencies [c281842]
- Updated dependencies [3d00b21]
- Updated dependencies [99a0851]
- Updated dependencies [c0d8052]
- Updated dependencies [2243710]
- Updated dependencies [014cd90]
- Updated dependencies [0f3235c]
- Updated dependencies [50db8f5]
- Updated dependencies [0f3235c]
- Updated dependencies [3838b39]
- Updated dependencies [6f8fea2]
- Updated dependencies [8de878a]
- Updated dependencies [e1b32d7]
- Updated dependencies [2a2328a]
- Updated dependencies [f5eb2a5]
- Updated dependencies [3415e55]
- Updated dependencies [dcd750d]
- Updated dependencies [7a54c77]
- Updated dependencies [3e5e3ff]
- Updated dependencies [0034f1d]
- Updated dependencies [a2bf607]
- Updated dependencies [f10bcbf]
- Updated dependencies [64647b2]
- Updated dependencies [0317ce5]
- Updated dependencies [abaae39]
- Updated dependencies [0bd9078]
- Updated dependencies [4521f7e]
- Updated dependencies [a600e5f]
- Updated dependencies [9045d2a]
- Updated dependencies [bf2bb87]
- Updated dependencies [aee310e]
- Updated dependencies [0a21903]
- Updated dependencies [836230d]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [2285afe]
- Updated dependencies [014cd90]
- Updated dependencies [8231489]
- Updated dependencies [3cc9d3d]
- Updated dependencies [ebfa98f]
- Updated dependencies [b9abd20]
- Updated dependencies [e3d7275]
- Updated dependencies [6980188]
- Updated dependencies [014cd90]
- Updated dependencies [e8f1f41]
- Updated dependencies [e33f628]
- Updated dependencies [343876f]
- Updated dependencies [b2984a2]
- Updated dependencies [dde534b]
- Updated dependencies [b34ed91]
- Updated dependencies [0e17f91]
- Updated dependencies [77ad5ec]
- Updated dependencies [330a48e]
- Updated dependencies [f9a241c]
- Updated dependencies [b877231]
- Updated dependencies [4809bee]
- Updated dependencies [e6e624b]
- Updated dependencies [96b06ae]
- Updated dependencies [0f3235c]
- Updated dependencies [2af23a9]
- Updated dependencies [c9c4826]
- Updated dependencies [79d8d48]
- Updated dependencies [87eba5d]
- Updated dependencies [2c43780]
- Updated dependencies [aecbd9d]
- Updated dependencies [7867395]
- Updated dependencies [965e277]
- Updated dependencies [ec55770]
- Updated dependencies [56c09d7]
- Updated dependencies [3e5a295]
- Updated dependencies [cc64389]
- Updated dependencies [9e97085]
- Updated dependencies [c8a08d4]
- Updated dependencies [7244252]
- Updated dependencies [71aa7cc]
- Updated dependencies [cb357cb]
- Updated dependencies [0e521a4]
- Updated dependencies [2759ed8]
- Updated dependencies [9b98109]
- Updated dependencies [2af23a9]
- Updated dependencies [1726356]
- Updated dependencies [aaea8da]
- Updated dependencies [a64fb76]
- Updated dependencies [50b429c]
- Updated dependencies [fc566f5]
- Updated dependencies [7ec5e72]
- Updated dependencies [a1ac5d9]
- Updated dependencies [9e97085]
- Updated dependencies [88a71a0]
- Updated dependencies [ee26dd2]
- Updated dependencies [f934fff]
- Updated dependencies [02e8509]
- Updated dependencies [d529513]
- Updated dependencies [b166eff]
- Updated dependencies [be671b8]
- Updated dependencies [5360822]
- Updated dependencies [432551b]
- Updated dependencies [8fa0909]
- Updated dependencies [9e7b2b6]
- Updated dependencies [dd18fa8]
- Updated dependencies [8fa0909]
- Updated dependencies [33bb81c]
- Updated dependencies [d1cd0a1]
- Updated dependencies [c8a08d4]
- Updated dependencies [7e55522]
- Updated dependencies [28da570]
- Updated dependencies [962d6ae]
- Updated dependencies [8fa0909]
- Updated dependencies [9d95c3f]
- Updated dependencies [55d3d53]
- Updated dependencies [525150c]
- Updated dependencies [dd97531]
- Updated dependencies [2af23a9]
- Updated dependencies [bd6ceb4]
- Updated dependencies [6925f52]
- Updated dependencies [a584760]
- Updated dependencies [7a54c77]
- Updated dependencies [fb2d9c3]
- Updated dependencies [014cd90]
- Updated dependencies [dfd68de]
- Updated dependencies [0dce021]
- Updated dependencies [b24d698]
- Updated dependencies [9032149]
- Updated dependencies [b61deb5]
- Updated dependencies [851be50]
- Updated dependencies [28da570]
- Updated dependencies [db55f37]
- Updated dependencies [0f3235c]
- Updated dependencies [cd7e775]
- Updated dependencies [2af23a9]
- Updated dependencies [40a7dab]
- Updated dependencies [082ddd7]
- Updated dependencies [4521f7e]
- Updated dependencies [90e1c93]
- Updated dependencies [fc08728]
- Updated dependencies [2af23a9]
- Updated dependencies [b204582]
- Updated dependencies [0966517]
- Updated dependencies [4d479d1]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [f934fff]
- Updated dependencies [c62c1b2]
- Updated dependencies [e8f1f41]
- Updated dependencies [d9a6e1e]
- Updated dependencies [7710982]
- Updated dependencies [b977b8a]
- Updated dependencies [c7b527c]
- Updated dependencies [59fc4d9]
- Updated dependencies [f934fff]
- Updated dependencies [1fce39d]
- Updated dependencies [6dd0c95]
- Updated dependencies [4c5811c]
- Updated dependencies [e011b27]
- Updated dependencies [12b97e0]
- Updated dependencies [dc1279f]
- Updated dependencies [68fe399]
- Updated dependencies [d25da8a]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [34f4903]
- Updated dependencies [d1859af]
- Updated dependencies [014cd90]
- Updated dependencies [dfd68de]
- Updated dependencies [a5ed5c5]
- Updated dependencies [ab01163]
- Updated dependencies [44f5935]
- Updated dependencies [8ab0523]
- Updated dependencies [91fdd54]
- Updated dependencies [8b4741d]
- Updated dependencies [86b0209]
- Updated dependencies [00a880a]
- Updated dependencies [0e036c0]
- Updated dependencies [80db3ab]
- Updated dependencies [cf5415d]
- Updated dependencies [bb1ebae]
- Updated dependencies [e53c8f2]
- Updated dependencies [c76af17]
- Updated dependencies [014cd90]
- Updated dependencies [78733ca]
- Updated dependencies [24f66a6]
- Updated dependencies [d529513]
- Updated dependencies [6eaa778]
- Updated dependencies [6e014aa]
- Updated dependencies [bf4e447]
- Updated dependencies [089b085]
- Updated dependencies [d1cd0a1]
- Updated dependencies [afdb44a]
- Updated dependencies [76a52f9]
- Updated dependencies [a2ee0c9]
- Updated dependencies [9032149]
- Updated dependencies [8fa0909]
- Updated dependencies [75e8028]
- Updated dependencies [492ef41]
- Updated dependencies [0bf1cdc]
- Updated dependencies [ada1d03]
- Updated dependencies [2ac436e]
- Updated dependencies [5aa6c72]
- Updated dependencies [014cd90]
- Updated dependencies [786360e]
- Updated dependencies [c0ef8aa]
- Updated dependencies [2af23a9]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d984e8c]
- Updated dependencies [6dd0c95]
- Updated dependencies [aef2cec]
- Updated dependencies [35faa36]
- Updated dependencies [6a51ea9]
- Updated dependencies [737071c]
- Updated dependencies [9c59e57]
- Updated dependencies [c7b527c]
- Updated dependencies [27db304]
- Updated dependencies [7839ab1]
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/sdk@4.0.0
  - @domicile-desktop/manganese-portal-dialog-screen-cast@1.0.0
  - @domicile-desktop/manganese-portal-dialog@1.0.0
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/manganese-portal-dialog-screenshot@1.0.0
  - @domicile-desktop/manganese-portal-dialog-agent@1.0.0
  - @domicile-desktop/manganese-portal-dialog-access@1.0.0
  - @domicile-desktop/manganese-portal-dialog-account@1.0.0
  - @domicile-desktop/manganese-portal-dialog-app-chooser@1.0.0
  - @domicile-desktop/manganese-portal-dialog-dynamic-launcher@1.0.0
  - @domicile-desktop/manganese-portal-dialog-file-chooser@1.0.0
  - @domicile-desktop/manganese-portal-dialog-global-shortcuts@1.0.0
  - @domicile-desktop/manganese-portal-dialog-input-capture@1.0.0
  - @domicile-desktop/manganese-portal-dialog-print@1.0.0
  - @domicile-desktop/manganese-portal-dialog-remote-desktop@1.0.0
  - @domicile-desktop/manganese-portal-dialog-usb@1.0.0
  - @domicile-desktop/manganese-portal-dialog-wallpaper@1.0.0
