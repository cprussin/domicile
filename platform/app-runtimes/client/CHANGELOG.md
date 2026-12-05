# @domicile-desktop/app-host-client

## 0.1.0

### Minor Changes

- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.

### Patch Changes

- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- Updated dependencies [e011b27]
- Updated dependencies [8de878a]
- Updated dependencies [ee26dd2]
- Updated dependencies [0317ce5]
- Updated dependencies [55d3d53]
- Updated dependencies [56c09d7]
- Updated dependencies [343876f]
- Updated dependencies [e8f1f41]
- Updated dependencies [abaae39]
- Updated dependencies [8635664]
- Updated dependencies [c0ef8aa]
- Updated dependencies [6dd0c95]
- Updated dependencies [2759ed8]
- Updated dependencies [90e1c93]
- Updated dependencies [3838b39]
- Updated dependencies [d984e8c]
- Updated dependencies [bd6ceb4]
- Updated dependencies [fc566f5]
- Updated dependencies [59fc4d9]
- Updated dependencies [082ddd7]
- Updated dependencies [ec55770]
- Updated dependencies [79d8d48]
- Updated dependencies [aaea8da]
- Updated dependencies [2c43780]
- Updated dependencies [75e8028]
- Updated dependencies [c76af17]
- Updated dependencies [962d6ae]
- Updated dependencies [28da570]
- Updated dependencies [44f5935]
- Updated dependencies [be671b8]
- Updated dependencies [78733ca]
- Updated dependencies [7e55522]
- Updated dependencies [28da570]
- Updated dependencies [71aa7cc]
- Updated dependencies [c8a08d4]
- Updated dependencies [089b085]
- Updated dependencies [bf2bb87]
- Updated dependencies [330a48e]
- Updated dependencies [432551b]
- Updated dependencies [c0d8052]
- Updated dependencies [2a2328a]
- Updated dependencies [e8f1f41]
- Updated dependencies [6dd0c95]
- Updated dependencies [3cc9d3d]
- Updated dependencies [34f4903]
- Updated dependencies [3e5a295]
- Updated dependencies [96b06ae]
- Updated dependencies [0e17f91]
- Updated dependencies [a600e5f]
- Updated dependencies [2243710]
- Updated dependencies [aecbd9d]
- Updated dependencies [12b97e0]
- Updated dependencies [f9a241c]
- Updated dependencies [1726356]
- Updated dependencies [83d6c24]
- Updated dependencies [24f66a6]
- Updated dependencies [4809bee]
- Updated dependencies [4521f7e]
- Updated dependencies [a584760]
- Updated dependencies [786360e]
- Updated dependencies [c7b527c]
- Updated dependencies [7839ab1]
- Updated dependencies [00a880a]
- Updated dependencies [68fe399]
- Updated dependencies [ebfa98f]
- Updated dependencies [90e1c93]
- Updated dependencies [395b9ed]
- Updated dependencies [cb357cb]
  - @domicile-desktop/sdk@4.0.0
