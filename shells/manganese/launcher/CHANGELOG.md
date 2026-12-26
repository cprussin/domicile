# @domicile-desktop/manganese-launcher

## 1.3.0

### Minor Changes

- 3227ed8: Manganese's `launcherHint` option replaces the launcher's empty-box hint.
- df77e5d: The launcher finds an app you just installed the first time you open it. `useOpeningApps` takes `appSearch`'s `opening` and `reread`, and whether the launcher is open and the desktop locked.
- 2c9d3e7: A browser profile's tag in the launcher, such as `!work`, opens sites and searches in that profile and previews them with its cookies. `!private` is `!p`'s twin. `useBrowserProfiles` follows the desk's profiles.
- fb2d9c3: Move the shell's surfaces onto the `springs.*` tokens:
  
  - `Popover` grows from its trigger, and `ModalDialog` takes an `origin` (or a `DialogOrigin` around it) to spring from and back into. Portal dialogs and the file picker spring from the window that asked, and the launcher from the bar button that opened it.
  - `SlideOver`, `Toaster` and `LevelToast` move on springs; a swiped toast leaves at the speed it was let go.
  - What is in a `ListRow` drawer fades and slides into place on springs.
  - Menus, `Select` lists and tooltips fade in rising 2px off their anchor.
  - The region picker's corners snap out on a spring when let go, and the recording toolbar springs in.
  - The lock's clock and field, page dialogs and the workspace switcher's highlight move on springs.
- d529513: The launcher's preset adds the color tokens `syntaxVariable` and `syntaxType`,
  which color code variables and types, headline levels and file kinds in a
  preview. The list, preview and search box draw `fillSubtle` and `fillSelected`,
  so their backgrounds are slightly lighter, and a folder's tiles take the tint of
  each file kind's color.
- bf0f61a: The launcher's `!t` tag lists only the open browser pages that hold the other words, or all of them for none, and only a profile's with its tag. Ctrl+Shift+A in a browser window opens the launcher with it: `BrowserCommand.SearchPages`, which `Stage` reports through `onSearchPages`. The `launcher` command takes the text its box starts with, which `WindowState.launcherLine` holds and `Launcher` takes as `line`.
- bf0f61a: The launcher lists open windows whose title, site or application's name holds the words typed, between the applications and the files, and Enter switches to one. `Launcher` takes `windows`, `Launch.Switched` names the window picked, `WindowAction.LauncherWindowPicked` goes to it even when an agent's seat holds it, `WindowState.recent` holds the windows by last use, and `applicationOf` and `windowIconOf` give a window's application and icon.

### Patch Changes

- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
- c354742: The launcher keeps the row you moved to highlighted as files are found, instead of highlighting the one that took its place.
- ab01163: An app picked in the launcher starts even when the launcher is reopened before it finishes closing. A file picked just before closing the launcher no longer opens the next time it closes.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- b24883a: Typing `constructor` or `toString` in the launcher or an address bar searches for it, and previewing a folder with a file named `x.constructor` lists it, rather than replacing the desktop with an error.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 3d00b21: The launcher's match count includes apps and bookmarks, and shows only when something matched.
- 4135d23: The launcher takes an optional `settle`, which waits for the highlight to rest
  before the preview loads, so its tests end the wait instead of racing a timer.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- c5df340: The launcher previews a site or search with the default profile's sign-ins, and a private row privately.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 50b429c: `ListFilter`: a box that filters the list below it and walks its highlight with the list keys while focus stays in the box. The launcher, the clipboard history and the file picker share it.
- 51a8f09: The launcher offers a site or search in each profile but the default one, not only in Private.
- c354742: A name of this computer or network typed in the address bar or launcher, such as `homeassistant.local:8123` or `app.localhost:3000`, opens as a page over http instead of being searched.
- eeec4a6: An IP address typed in the address bar or launcher opens as a page, over http, as `localhost` does too. So does a punycode host, and words after `example.com:` are searched.
- aef2cec: Pressing a song or PDF preview leaves the keyboard in the launcher's search box.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- 0e036c0: Enter in the launcher on a file no app opens asks which of your apps to
  open it with, instead of saying none can. `apps.openers` offers every listed
  app that takes a file for such a file, and `AppChooser` takes a `note` over its list and
  `filterable` for a box that filters it.
- 492ef41: The launcher, clipboard and dialogs stay on the monitor they opened on and leave the others usable, and the screenshot picker covers every monitor. `PinnedDialog` keeps a `ModalDialog` on its screen, and `ModalDialog` takes `wide`.
- 93a6ece: A screen reader hears what dictation is doing. The launcher's list of results has a name, and the page picker's Widen button is named by its word.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- 5aa6c72: `previewFile` lists a directory's subdirectories first, and says how many files and subdirectories it holds in `holds`, which the launcher shows.
- 8b4741d: Opening a file that can't be read from the launcher, such as a mistyped path,
  says so in a dialog. It showed nothing, and no window got the keyboard back.
- 587b11c: The launcher's site and search preview loads again in the highlighted row's profile, or privately, when that differs from the row before.
- 35faa36: Settings and Scanner line up: even gaps around rows in a card, fields as wide as their row, no cut off night light schedule, seconds named beside their fields, and quieter secondary text where it wasn't.
- 27db304: The helpers only the package's tests and stories use are no longer published
  with it.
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
- Updated dependencies [0f3235c]
- Updated dependencies [99a0851]
- Updated dependencies [c0d8052]
- Updated dependencies [2243710]
- Updated dependencies [014cd90]
- Updated dependencies [0f3235c]
- Updated dependencies [50db8f5]
- Updated dependencies [3838b39]
- Updated dependencies [6f8fea2]
- Updated dependencies [8de878a]
- Updated dependencies [e1b32d7]
- Updated dependencies [2a2328a]
- Updated dependencies [6c01657]
- Updated dependencies [3415e55]
- Updated dependencies [7a54c77]
- Updated dependencies [3e5e3ff]
- Updated dependencies [0034f1d]
- Updated dependencies [a2bf607]
- Updated dependencies [f10bcbf]
- Updated dependencies [64647b2]
- Updated dependencies [be80faf]
- Updated dependencies [0317ce5]
- Updated dependencies [abaae39]
- Updated dependencies [0bd9078]
- Updated dependencies [4521f7e]
- Updated dependencies [a600e5f]
- Updated dependencies [9045d2a]
- Updated dependencies [b24883a]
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
- Updated dependencies [8b4741d]
- Updated dependencies [77ad5ec]
- Updated dependencies [330a48e]
- Updated dependencies [f9a241c]
- Updated dependencies [fdf293c]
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
- Updated dependencies [d529513]
- Updated dependencies [c8a08d4]
- Updated dependencies [7244252]
- Updated dependencies [71aa7cc]
- Updated dependencies [cb357cb]
- Updated dependencies [0e521a4]
- Updated dependencies [2759ed8]
- Updated dependencies [9b98109]
- Updated dependencies [2af23a9]
- Updated dependencies [0b21ff1]
- Updated dependencies [1726356]
- Updated dependencies [aaea8da]
- Updated dependencies [a64fb76]
- Updated dependencies [50b429c]
- Updated dependencies [fc566f5]
- Updated dependencies [cbfa4d1]
- Updated dependencies [7ec5e72]
- Updated dependencies [a1ac5d9]
- Updated dependencies [c354742]
- Updated dependencies [9e97085]
- Updated dependencies [88a71a0]
- Updated dependencies [ee26dd2]
- Updated dependencies [2c9d3e7]
- Updated dependencies [196047d]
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
- Updated dependencies [2af23a9]
- Updated dependencies [bd6ceb4]
- Updated dependencies [a584760]
- Updated dependencies [7a54c77]
- Updated dependencies [fb2d9c3]
- Updated dependencies [51460e6]
- Updated dependencies [014cd90]
- Updated dependencies [2a6155e]
- Updated dependencies [dfd68de]
- Updated dependencies [0dce021]
- Updated dependencies [b24d698]
- Updated dependencies [b61deb5]
- Updated dependencies [851be50]
- Updated dependencies [28da570]
- Updated dependencies [db55f37]
- Updated dependencies [6c0f9be]
- Updated dependencies [cd7e775]
- Updated dependencies [2af23a9]
- Updated dependencies [40a7dab]
- Updated dependencies [082ddd7]
- Updated dependencies [4521f7e]
- Updated dependencies [90e1c93]
- Updated dependencies [fc08728]
- Updated dependencies [2af23a9]
- Updated dependencies [b204582]
- Updated dependencies [0f3235c]
- Updated dependencies [eeec4a6]
- Updated dependencies [0966517]
- Updated dependencies [4d479d1]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [f934fff]
- Updated dependencies [c62c1b2]
- Updated dependencies [d529513]
- Updated dependencies [e8f1f41]
- Updated dependencies [d9a6e1e]
- Updated dependencies [7710982]
- Updated dependencies [b977b8a]
- Updated dependencies [c7b527c]
- Updated dependencies [59fc4d9]
- Updated dependencies [f934fff]
- Updated dependencies [1fce39d]
- Updated dependencies [b19827e]
- Updated dependencies [bf0f61a]
- Updated dependencies [6dd0c95]
- Updated dependencies [4c5811c]
- Updated dependencies [e011b27]
- Updated dependencies [12b97e0]
- Updated dependencies [dc1279f]
- Updated dependencies [68fe399]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [34f4903]
- Updated dependencies [d1859af]
- Updated dependencies [7c1bae7]
- Updated dependencies [014cd90]
- Updated dependencies [dfd68de]
- Updated dependencies [a5ed5c5]
- Updated dependencies [44f5935]
- Updated dependencies [8ab0523]
- Updated dependencies [91fdd54]
- Updated dependencies [8b4741d]
- Updated dependencies [86b0209]
- Updated dependencies [00a880a]
- Updated dependencies [0e036c0]
- Updated dependencies [80db3ab]
- Updated dependencies [173803e]
- Updated dependencies [cf5415d]
- Updated dependencies [bb1ebae]
- Updated dependencies [e53c8f2]
- Updated dependencies [c76af17]
- Updated dependencies [014cd90]
- Updated dependencies [78733ca]
- Updated dependencies [24f66a6]
- Updated dependencies [d529513]
- Updated dependencies [6eaa778]
- Updated dependencies [bf4e447]
- Updated dependencies [089b085]
- Updated dependencies [d1cd0a1]
- Updated dependencies [afdb44a]
- Updated dependencies [76a52f9]
- Updated dependencies [a2ee0c9]
- Updated dependencies [0f3235c]
- Updated dependencies [9032149]
- Updated dependencies [8fa0909]
- Updated dependencies [75e8028]
- Updated dependencies [492ef41]
- Updated dependencies [0bf1cdc]
- Updated dependencies [93a6ece]
- Updated dependencies [ada1d03]
- Updated dependencies [2ac436e]
- Updated dependencies [5aa6c72]
- Updated dependencies [014cd90]
- Updated dependencies [786360e]
- Updated dependencies [c0ef8aa]
- Updated dependencies [2af23a9]
- Updated dependencies [0ee2e8f]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d984e8c]
- Updated dependencies [6dd0c95]
- Updated dependencies [aef2cec]
- Updated dependencies [35faa36]
- Updated dependencies [6a51ea9]
- Updated dependencies [737071c]
- Updated dependencies [9c59e57]
- Updated dependencies [f9a7123]
- Updated dependencies [c7b527c]
- Updated dependencies [d2812c8]
- Updated dependencies [27db304]
- Updated dependencies [7839ab1]
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/sdk@4.0.0
  - @domicile-desktop/system-apps@2.0.0
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/manganese-address@1.1.1
  - @domicile-desktop/manganese-browser@1.0.0

## 1.2.0

### Minor Changes

- befeb71: Gmail and Messages inboxes, the Gmail bar module and launcher bookmarks take a `profile`, the browser profile they open in, so two Gmail accounts can live in two profiles. A site's app window is now in a browser profile, its site's by default, and `domicile open --app --profile <id>`, `browser.openApp(url, { profile })` and `browser.fetch(url, { profile })` pick one.
- 9bd54ab: The config can name a terminal with `terminal`, such as `["kitty"]`. When it does, applications that run in a terminal, such as htop and vim, show up in the launcher and under "Open with", and `domicile open` runs them in it. Meta+Return opens it in Manganese. Without one, nothing changes: Domicile still has no default terminal.
- 8eb261d: `!g` in the launcher offers only a Google search for the words, skipping the other matches.

### Patch Changes

- a9b83d4: The launcher's empty box names a few site codes: "Try !yt, !wiki or !gh."
- 046d172: A tag typed after the words, as in `kate bush !yt`, searches on Enter instead of offering tag completions.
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
- Updated dependencies [8eb261d]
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
  - @domicile-desktop/system-apps@1.3.0
  - @domicile-desktop/manganese-address@1.1.0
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
  - @domicile-desktop/system-apps@1.2.0
  - @domicile-desktop/manganese-address@1.0.3
  - @domicile-desktop/manganese-host@2.0.2

## 1.1.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-address@1.0.2
  - @domicile-desktop/manganese-host@2.0.1
  - @domicile-desktop/system-apps@1.1.1

## 1.1.0

### Minor Changes

- f71cc09: The Downloads bar item's panel opens by itself as a download starts, on the screen with the keyboard, and stays until dismissed. Removed downloads slide out as cleared notifications do. As the last download finishes, the item eases from its percent to a check and "Done", then back to its icon. Opening a file no app opens says so, in the downloads panel and in the launcher, instead of doing nothing.
  
  - `LeavingRow` and `useLeavingRows` (component library) hold the notification drawer's arrive and leave motion; `ListRow` takes it as `motion`.
  - `Bar` has `popsUp`: whether an item may open its panel by itself.
  - `opens` and `nothingOpens` (`@domicile-desktop/system-apps/opens`) ask `domicile open --which` before opening a file.
  - `Launcher` takes `opens`.
- a113605: Inboxes open as app windows instead of a page in the notifications drawer. Messages is one window that keeps running in the background: closing it hides it. Each Gmail account has one window, reused by its inbox row, its bar counter and its new-mail notifications. `Inbox.Page` is replaced by `Inbox.Window`, and an inbox's `launcherName` adds a launcher entry that opens its window.
- f18b865: Typing `!` in the launcher lists the site shortcuts (`!yt`, `!wiki`, `!p`, …) with what each does, narrowing as you type. Enter, Tab or a click fills one in.
- dc90c70: The launcher's inbox preview is centered at any height, shows up to eight newest unread emails, and marks an inbox with nothing unread with a check.
- 5bdc699: The launcher previews an inbox by its account, unread count and newest unread mail, instead of the command it runs.
- 6825067: The launcher is a quicker panel: the search box is its header (no "Open" title, no outline, a line under it), it is narrower (880px), matched letters are bold rather than teal, the picked row is a neutral highlight, and the footer is gone. Glass dialogs are near white in light mode. `Input` takes `flush`, `ModalDialog` takes `titleHidden`, and `ModalDialog`'s `lg` size is 880px.
- 7aa450b: Page Down and Page Up move the highlight a page in the launcher, clipboard history, file picker and app chooser. Ctrl+D and Ctrl+U move it half a page. `stepOf` in `list-walk` takes the page size, which `pageOf` measures from the list's scroller.

### Patch Changes

- a2def76: Rework the clipboard history to look and steer like the launcher: a search box that narrows the copies, one highlight for keyboard and pointer, readable rows with a text or link glyph, and the previous copy highlighted on open so Enter swaps back. The launcher's result rows move to the component library as `ResultList`, `RowTile` and `Marked`.
- e455955: `domicile open <file|folder|url>` opens anything: a web link in a browser window, anything else with its type's default from `mimeapps.list`, supertypes counted (a `text/plain` default opens Markdown and source code). `domicile open --app <url|module>` opens a site or app module as an app. Domicile's `xdg-open` and the launcher's Enter run it, so apps, terminals and the launcher agree. `open-url`, `open-app` and `run-app` are gone: use `open` and `open --app`.
- 670713c: The app chooser asks in plain words. With one application it asks "Open Claude?" beside Claude's icon ("Chromium wants to open this link in Claude."); with several, "Choose an app to open this link"; with none, "No app can open this link" and only Close. The link shows on one muted line at the bottom. `AppChooser` takes `asker`, `opened` and `address` in place of `title` and `description`.
- cd52ce3: The launcher's "Open with…" now lists first the app Enter opens the file with, so the two always agree. `domicile open --which <file|url>` prints the app `domicile open` would run, and the desktop puts its own `domicile` first on its apps' `PATH`.
- e7cbd52: The Open With dialog matches the other dialogs: launcher-style rows with a neutral wash on the picked app, 16px names, no ring around the list, and who asks in the footer. `LogoTile` in `RowTile` shows a logo in a row tile's place; the launcher uses it.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- 2fe5852: Everything that took `system(domicile)` takes `desktop(domicile)`, or the namespace it calls.
  
  - SDK: `keyboard.keymaps` and `keyboard.selectKeymap`. `watchMenu`, `readIconTheme`, `watchIconTheme` and `previewFile` take `{ dbus }` or `{ files }`. `MenuSystem`, `IconThemeSystem` and `PreviewSystem` are `MenuDesktop`, `IconThemeDesktop` and `PreviewDesktop`.
  - system-apps: functions take `AppsDesktop` (`./apps-desktop`). `./fake-system`'s `fakeSystem` is `./fake-desktop`'s `fakeDesktop`.
  - component-library: `AppChooser`'s `system` prop is `domicile`; `PortalDialogs`' `systemOf` is `desktopOf`, and its `host` is a whole `DomicileHost`; `systemFolders` is `desktopFolders`, over `domicile.files`; `usePictureUrl` and `useApps` take `domicile.files` and `AppsDesktop`.
- 8b5c0ca: Widen the launcher back to the `xl` dialog size so the preview has room.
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
- Updated dependencies [e612f06]
- Updated dependencies [6825067]
- Updated dependencies [cd02e0e]
- Updated dependencies [840418d]
- Updated dependencies [7aa450b]
- Updated dependencies [57b5b1f]
- Updated dependencies [b2c6fd5]
- Updated dependencies [a472a59]
- Updated dependencies [93f015d]
- Updated dependencies [b85d9bb]
- Updated dependencies [fccc784]
- Updated dependencies [2bf4b18]
- Updated dependencies [e1205bb]
- Updated dependencies [40d7378]
- Updated dependencies [670713c]
- Updated dependencies [cd52ce3]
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
  - @domicile-desktop/system-apps@1.1.0
  - @domicile-desktop/manganese-address@1.0.1

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/manganese-address@1.0.0
  - @domicile-desktop/manganese-host@1.0.0
  - @domicile-desktop/sdk@1.0.0
  - @domicile-desktop/system-apps@1.0.0
