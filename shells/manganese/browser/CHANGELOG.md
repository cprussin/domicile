# @domicile-desktop/manganese-browser

## 1.0.0

### Major Changes

- cbfa4d1: Manganese's browser UI moves out of `@domicile-desktop/manganese-window-management` into the new `@domicile-desktop/manganese-browser`: the address bar, menus, find bar, zoom, site permissions and the hooks that read a `<webview>`'s page state. `manganese-window-management/browser/AppMenuBar` and `manganese-window-management/browser/browser-command` are `manganese-browser/AppMenuBar` and `manganese-browser/browser-command`.
- d529513: Ctrl+L and Alt+D give a browser window's address field the keyboard with its
  text selected, as in Chrome; Escape there puts the address back and gives the
  keyboard to the page.
  
  - `BrowserCommand.FocusAddress` is the command; `BROWSER_KEYS` keeps both keys
    from extensions.
  - Breaking: `AddressBar` requires `onLeave`, and takes a `ref` to its field.

### Minor Changes

- 99a0851: The tray's menu groups icons into In the tray, Hidden and a folded list of those turned off, shows each row's pin and `⋯` under the pointer, turns extensions on and off from `⋯`, and names its profile with `ProfileChip`. `ListRow` takes `muted` and hides `actions` too with `endOnHover`; `PanelSection` takes `quiet`; `PanelFooter` centers over an `overPhoto` popover's padding.
- 2c9d3e7: A browser profile's tag in the launcher, such as `!work`, opens sites and searches in that profile and previews them with its cookies. `!private` is `!p`'s twin. `useBrowserProfiles` follows the desk's profiles.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.

### Patch Changes

- fdf293c: An agent's desktop `screenshot` blacks out private windows, labeled "Contents
  hidden: private window": every private page, and what the shell marks
  `data-domicile-private`, such as manganese's private window titles and
  address bars and Back and Forward menus. A private page's popups, such as a
  `<select>`'s list, are blacked out with it. `domicile screenshot --fit` takes
  `--hide-private` for the same, and the engine's command socket answers
  `private_areas`. Reading the shell, `browser_snapshot` hides what it marks
  and any name holding a private window's title or address, and the engine
  refuses `browser_screenshot` of the shell while it shows a private window.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- d529513: `browserCommandFor` matches a letter in either case and reads Shift from
  `shiftKey`, so Ctrl+Shift+I and Ctrl+Shift+P work with Caps Lock on, and
  Ctrl+I and Ctrl+P no longer match.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 0f3235c: An app's open menu follows the app switching its radio items.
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
- 0f3235c: The profile menu stays open after a pin, which dropped the pins until the engine answered again.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- Updated dependencies [90e1c93]
- Updated dependencies [8fa0909]
- Updated dependencies [cc0a855]
- Updated dependencies [8635664]
- Updated dependencies [395b9ed]
- Updated dependencies [83d6c24]
- Updated dependencies [0f3235c]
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
- Updated dependencies [b19827e]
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
  - @domicile-desktop/manganese-address@1.1.1
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/manganese-page-requests@1.3.1
