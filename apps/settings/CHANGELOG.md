# @domicile-desktop/app-settings

## 0.3.0

### Minor Changes

- cf03845: A config that sets no keyboard layout types on the one the computer was set up with (`localectl`), on the lock screen too, instead of `us`. Settings › Keyboard shows it.
- 37e5470: Settings, under **Privacy**, lists the parts of sites you hid, each with **Show again**.
- 2f57127: Settings › Keyboard lists every shortcut on the desktop: the shell's in every mode with what each does, extensions' commands and the ones apps bind through the GlobalShortcuts portal. Search by words or keys. Keys two things want are flagged on both.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.
- b24d698: Settings lists its pages in groups and searches them: `/` or Ctrl+F finds a
  page, a setting or an option the shell declares, and opens it with its row
  marked.
  
  - Apps holds startup commands, what the launcher's search leaves out, and what
    apps may do. Advanced holds logs, the config and the shell as code. Site
    permissions and Site data open from Privacy, and the shell's options from
    Appearance. The old pages' addresses, such as `domicile-settings startup`,
    open the page that holds them.
  - In a narrow window the list and the page take turns.
  - The component library adds `RowGroup`, a raised group of rows under a
    heading, and the color tokens `page` and `raised`.
  - Focus stays in the window as pages open and close, and Escape then Tab
    leaves the code editor. `Tabs` takes a `label`, its tab bar's name.
- c76af17: The engine takes the tracking out of a link from one site to another: in
  Standard, click ids such as `fbclid`, `gclid` and `msclkid` (Brave's list);
  in Strict, the `utm_` campaign parameters too. Off keeps everything. Each
  profile's new `protections.remove_tracking_from_links`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch.
- 87c2610: A new person's first login opens setup, which asks for the keyboard, the look,
  another browser's history and when to lock, a question at a time.
  `domicile://settings/setup` opens it again. A shell that lists a `tour` command
  gets it sent at the end.
- e8f1f41: Extensions are switched on per profile. The Settings app's Extensions page has no switch: it shows the profiles each extension is on in, with **Choose profiles**, shows its settings while it is off, and asks which profiles a folder just loaded goes on in. The tray's menu switches an extension the config lists by a temporary change of the profile's list, until the desktop restarts. The Profiles page does the same on a read-only config, and on one it writes changes the file's list in one click; either way it shows "Changed from your config" with Reset. The SDK drops `extensions.setEnabled`; `browser.setExtensionEnabled` switches through the config where the config sets it, and `browser.changedExtensions` and `browser.resetExtension` show and end those changes.
- fc566f5: The engine hides cookie banners and blocks the scripts that show them, with the config's new `browser.cookie_banner_lists` (the EasyList Cookie List and uBlock Origin's cookie notices unless set), in each profile whose new `protections.hide_cookie_banners` is on, which it is unless set. A shield turns it on or off for a site or a window as `hideCookieBanners`, and Settings › Privacy has a switch for it.
- 286de9e: Settings › Privacy lists the sites whose protections the shield changed in the chosen profile, with **Turn back on** or **Remove** for each. The engine's command socket lists and sets them with `site_privacy` and `set_site_privacy`.
- bd6ceb4: The engine hides the device's details from pages, as Brave farbles them: a
  canvas's exported pixels, what an `OfflineAudioContext` renders and
  `navigator.hardwareConcurrency` come out a little off, the same way for one
  site all session and differently for each site and each start. Off reads the
  truth. Each profile's new `protections.hide_device_details`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch, "Hide your
  device's details".
- 343876f: The engine blocks ads and trackers in every website's page, with adblock-rust and the config's `browser.block_lists` (EasyList, EasyPrivacy and uBlock Origin's filters unless set) plus the user's `browser.block_rules`. Each profile's `protections.block_ads_and_trackers` is `standard`, which blocks other sites' ads and trackers, `strict`, which blocks a site's own too and is a private profile's default, or `off`. Settings › Privacy chooses it per profile.
- bb1ebae: Settings and History follow the token overrides in the config's
  `shell_options.theme`, live. The compositor serves them to apps as
  `com.domicile_desktop.appearance`'s `theme-overrides` in its Settings portal.
  An app module applies them with `followThemeOverrides` from
  `@domicile-desktop/sdk-component-library/theme-overrides`, or reads them with
  `watchThemeOverrides` from `@domicile-desktop/sdk/theme-overrides`.
- 9f34661: Settings changes a config it cannot write until the desktop restarts or the file changes that setting, marking each change with Reset. The compositor holds the changes: `set_config_override`, `reset_config_overrides` and `config_overrides` on the control socket.
- 714f710: Settings draws each display profile's monitors as they sit on the desktop, to
  drag into place or move with the arrow keys. A new profile starts with the
  monitors plugged in. `which_monitors` answers each monitor's `mode`.
- ac8e8ca: Settings lists the installed icon and pointer themes, and sets
  `theme.font_name` and `theme.monospace_font_name`. `domicile-app-host` answers
  `themes` with what is installed.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.
- c6b991f: Settings has a Touchpad & mouse page for `input.touchpad`, `input.mouse`,
  `theme.cursor_size` and `theme.cursor_hide_when_typing`.
- e3d7275: `onPage("displays", …)` in a shell's options shows an option or a group on that
  page of Settings. Manganese's are now on Appearance, Displays and Keyboard;
  options that name no page stay on Desktop options.
- 55d3d53: Each protection beside a page's ad blocking, hiding device details and removing tracking from links, turns on or off for the page's site or its window with a `<webview>`'s `setPrivacyProtection(name, on, "site" | "window")`, and reads back with `privacyProtections()` and `privacyProtectionsSetFor()`; every protection is off where ad blocking is. The engine's `site_privacy` lists a site's protections beside its mode and `set_site_privacy` takes `protections`, and Settings' Sites you changed lists and clears them.
- 014cd90: Change the keys of an extension's commands, or clear them, in Settings › Extensions or with the config's `extensions.settings.<id>.commands`: keys by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. Keys the desktop or another command holds are refused, and the command says who has them.

### Patch Changes

- 55763ff: In Settings, a second display you describe yourself lands beside the first, instead of being refused.
- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- f7fad63: Setup at a first login closes once another browser's history has come over, instead of ending the import.
- 71f49be: Settings' sites, site data, cameras and microphones follow what changes in other windows, once you come back to it.
- 79d8d48: `idle.ignore_pointer_motion` blanks and locks whether or not the pointer moves: its motion holds off neither timeout and lights no dark screen. Keys, touches, clicks and scrolling still do. For a mouse that reports motion by itself. The engine says whether each input was a key, a touch, pointer motion or another use of the pointer, and reports the rest however much the pointer moves.
- 0c5e4bb: Settings left open while the desktop changes to another shell shows that shell's options. It kept the old shell's, and refused a change to one with "no such option".
- 88a71a0: A disabled `Switch` fades, flattens its knob and grays its label, so it can't pass for a live one. Settings marks a page locked by a read-only config with a lock and plainer copy.
- a05d614: - An edit to the file a linked config or shell leads to shows in Settings, also after the link changes.
  - The desktop reloads its config when the file a linked config leads to is edited.
  - An open folder picker or a log export holds up no other request to `domicile-app-host`.
  - Two quick temporary changes to one list both stay, and a field whose change is refused goes back to its value.
  - The code editor in Advanced keeps unsaved text while another page is shown.
  - **Add a site** takes http for `localhost` and other loopback addresses that name no scheme.
  - An extension that one profile refuses to turn on shows the profiles it did go on in.
  - A failure to read agents on the web is said once until it works again.
- e6e624b: Easier to read and to press. A new `dangerFill` token colors `danger` buttons, the same red in both themes and dark enough for white text, and `warning` is a step darker in light mode. The default browser profile is a darker teal, `#0f766e`. A tab strip's buttons are 24px square instead of 20px.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- f5eb2a5: The agent dialog's "Entire desktop" is now **Full control**. While it is
  picked, a red warning says it hands the agent the computer, and the button
  reads **Give full control**. The bar, the capturing list and Settings › Agents
  say "full control" too.
- a9c7418: A site added on the Profiles page keeps its path's capitals, which the browser matches, and goes to a profile it can open in after the default one changes.
- 0f3235c: Settings can remove a monitor, display, profile or keymap when it can't change the config file.
- 7a54c77: Ctrl and a letter in browser windows, History, Settings, Scanner, lists and the screenshot dialog works on a keyboard layout without Latin letters, by the key's place on a US keyboard. `shortcutKey` in `@domicile-desktop/sdk/shortcut-key` does the same for a shell's own shortcuts.
- 2b62924: Settings' hints say what each setting does in plainer words.
- 3d00b21: `domicile-settings <page>` and `domicile open domicile://settings/<page>` take every page's title in kebab case, such as `touchpad-and-mouse` and `power-and-lock`.
- d89411a: Settings says what a number needs when it refuses one. 0 seconds was "not a whole number of seconds", and a bad scale was "Not a Highest scale".
- fc2c072: A layout typed on Settings' Keyboard page leaves out the last layout's variant,
  which kept the desktop on the old layout.
- 5b6f014: `/` and Ctrl+F go to Settings' search in a narrow window too, and each page of Settings opens at its top. `SearchField` calls `onReveal` for a key that goes to it while it is hidden.
- fc2c072: After renaming a display profile or keymap in Settings, Tab goes on to the next
  field, and a click on another control takes the first time.
- 6468fb4: Settings says so when it is opened on a page it doesn't have, such as with `domicile-settings nope`. It opened Appearance without a word.
- 20fe2b7: Settings and History follow the desktop's accent color, contrast and reduced motion, live. An app module does the same with `followPortalAppearance` from `@domicile-desktop/sdk-component-library/portal-appearance`, which replaces `followReducedMotion`, or reads the values with `watchPortalAppearance` from `@domicile-desktop/sdk/portal-appearance`.
- 9045d2a: `shellBuild` moved from `@domicile-desktop/component-library/vite-shell` to the
  new `@domicile-desktop/sdk-vite` package, so the component library holds only
  UI. The shells, apps and builder import it from there, and `shell-simple` uses
  it instead of its own copy of the CSS plugin.
- 217f82f: A temporary change of ad blocking on the Privacy page says so on its row, with Reset.
- cf58ea8: Enter adds the typed site under Settings → Privacy → Site permissions. Only the "Add site" button did.
- 35faa36: Settings and Scanner line up: even gaps around rows in a card, fields as wide as their row, no cut off night light schedule, seconds named beside their fields, and quieter secondary text where it wasn't.
- 75a1ab0: - A startup command keeps a backslash in double quotes that escapes nothing, as a shell does.
  - A color is saved as its picker closes, not once the focus leaves it.
  - Changing a setting leaves the config file's keys in order.
- 1bc9a96: An extension's lines on the Extensions page are spaced apart rather than ruled, so its profiles no longer sit against a line. `SettingRow` takes `divided={false}` for a row in a list that spaces its rows itself.
- 6142881: Site permissions names a site served over `http` by its whole address, apart from the `https` one.
- 4a60ec6: The monitor name shown as an example has a made-up serial number.
- 894d8e4: `SearchField` searches the page or list it heads: full size, with `/` and Ctrl+F when it is the window's own. Settings, History and Scanner use it, so their searches are full height instead of cramped.
- fc2c072: Scaling, rotating or switching a monitor on or off in Settings keeps a profile's monitors touching. The others stayed where they were, which left a gap the pointer couldn't cross, or laid one monitor over another.
- 089b085: Each browser profile has `protections`, all on unless the config turns one off: it blocks third-party cookies, sends Global Privacy Control, and hides the local IP address from WebRTC. Settings › Privacy switches them per profile.
- 22bf4b5: The Power & lock page's "PAM service" is now "Password check", with a plain hint. A search for "PAM" still finds it.
- 8393b21: Settings opens on a config module that did not evaluate, and says it has a mistake.
- a05d614: - A change to the config builds on the one before it, saved or not, so two quick changes both reach the file. A change the desktop refuses goes back to what the file has.
  - The app stays up while the desktop has yet to end a temporary change that no longer fits the file.
  - **Remove site** removes the settings the site has when it is pressed, and lists what is left if the desktop refuses some.
  - Rows on the Shell and Keyboard pages say when a temporary change differs from the config, with **Reset**.
  - The code editor keeps what is typed during a save, and its warning of an edit made elsewhere across tabs.
- 564c964: Settings:
  
  - A change on Profiles or Privacy writes only what it changes, so scriptlets a config turned off stay off, and the default filter lists stay the desktop's.
  - A temporary change to the pointer theme of one mode is marked on its row, with **Reset**.
  - Appearance leaves the pointer's temporary changes to Touchpad & mouse.
  - The code editor shows the file's new text after an edit that was undone.
  - A monitor plugged in while Displays is open is in the next new profile.
- 9f51bca: Settings → Extensions says "No extensions yet" when none is installed. It showed an empty box.
- 78df226: The file picker's column headers and other secondary text are faint again.
- 55763ff: Search in Settings finds every setting, such as Print, Play sound and Remove tracking from links.
- a584760: The config reads its theme and display rotations as the wire's own `Theme` and `DisplayTransform`, so the two cannot drift. In `@domicile-desktop/sdk/config`, `ThemeMode` is now `Theme` and `Transform` is now `DisplayTransform`, and `@domicile-desktop/sdk/config-schema`'s `themeModeSchema` and `transformSchema` are now `themeSchema` and `displayTransformSchema`.
- f07fb2d: Settings no longer loads a built shell, such as Manganese's 7 MB bundle, on every change. It took seconds and hundreds of MB.
- fc2c072: Settings names two monitors of a model that report no serial number by their display names in a profile. It wrote the same panel name for both, which the desktop refuses.
- d529513: A `theme` option overrides a shell's Panda tokens at run time:
  `option.theme` in the SDK, `applyThemeOverrides` in the component library,
  and `runManganese({ theme })` and `shell_options.theme` in manganese. The host
  checks `theme` values the Settings app writes, and the Settings app shows a
  `theme` option as set in the config file.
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
- Updated dependencies [014cd90]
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
- Updated dependencies [564c964]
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
- Updated dependencies [c7b527c]
- Updated dependencies [b9abd20]
- Updated dependencies [e17a093]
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
- Updated dependencies [714f710]
- Updated dependencies [02e8509]
- Updated dependencies [ac8e8ca]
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
  - @domicile-desktop/app-host-client@0.1.0

## 0.2.0

### Minor Changes

- 6f3ec06: Settings has a Profiles page: a card per browser profile with its color, whether it is private and its extension switches, and one list of the sites that open outside the default profile. Profiles, colors, Private and the default change in the config; extension switches and sites added here are saved by the desktop, under the config's. Adding a site that is already listed points at its row. The engine's command socket answers `browser_profiles` and `pin_browser_site`, and `set_extension_enabled` takes a `profile`.
- 60e7c7e: Settings shows "Not supported" in place of the HDR switch for a plugged-in monitor that can't show HDR. It learns which monitors those are from the new `which_monitors` question, which the compositor answers with each lit monitor's names and HDR state.
- 52e71af: Private windows are a private browser profile's: its extension switches say what runs there. The config's `extensions.settings.<id>.private` is gone, and a config that sets it is refused; so are the SDK's `inPrivate` on installed extensions and in `configureExtension()`, and the Settings app's and tray's "Allow in private windows". The tray now shows the extensions of the last focused page's browser profile ("Extensions in Work"): its icons are those switched on there, and its switches switch them in that profile, locked where the config sets them.
- 1036a91: Settings has a Troubleshooting page: **Detailed logging** turns on debug logging until the desktop restarts, and **Save logs** saves `domicile export-logs` to Downloads, with web addresses and window titles hidden unless you turn that off.
- ffe3faa: The desk's certificate request through the relay names only the desk's address. It had carried rcgen's default subject, "rcgen self signed cert", which Let's Encrypt refuses, so Connect from the web never got ready. A failed request now tries again after 2 minutes, doubling up to an hour, and **Try again** in Settings › Agents tries at once.
- 46d7737: Settings › Agents › Connect from the web turns on `agents.web`, which has the desktop run `domicile mcp --relay` so agents on the web, such as claude.ai, can reach it. Settings shows the desktop's address to copy into the agent, whether it is ready, and each agent signed in, with Sign out.
- 8ff882e: Extensions can run in private windows. Each extension's chrome://extensions settings are now yours to set: whether it runs in private windows and on local files, whether it may run user scripts, and which sites it runs on (when you click it, on specific sites, or on all sites). Set them in the config's `extensions.settings`, by extension id, or in the Settings app, which shows the ones an extension can use while it is on and moves Options and Uninstall to the bottom of its row. A setting the config drops goes back to Chrome's default.
- 133ce8a: Browser profiles have an order. The config's `browser.order` lists profile ids, and the profiles it leaves out follow by id. The compositor sends the profiles in that order, so the profile menu and Settings list them that way.
  
  Settings' Profiles page moves a profile up or down. After its swatches, a color well takes any color, and the swatches now include the theme's cyan.
  
  In the profile menu, middle-clicking a profile opens the page in a new window of that profile, using `ListRow`'s new `onMiddlePress`. The profile button writes its name in black on light colors, where white would be hard to read.

### Patch Changes

- 6f4cabd: `EmptyState` draws its icon on a tinted disc, and takes `tone="warning"` with a `detail` tooltip and `layout="inline"`. Panels that showed a line of text when empty or unreadable use it, and Saved networks opens from a button beside the Wi-Fi switch.
- b7d85c0: Danger buttons draw white text in both themes, and a `dangerGhost` variant draws red text with no fill. Settings uses it for Uninstall in Extensions and Stop in Agents.
- d57e6f6: Settings shows each extension's own icon, on the Extensions page and on each profile's card, instead of its initial, which stays for an extension without one. A profile card lists its extensions in two columns at most, so their names fit. The engine's extension list names each extension's icon file, which `domicile-app-host` hands to Settings as an image.
- 996cc29: A shell can hear when nobody has been at the desk for a time it chooses (`session.idleAfter`), or a time before the screens blank (`session.idleBeforeBlanking`). These replace `session.idleWarnings` and the `idle.warn_before_seconds` setting, which are gone.
- c454256: A display profile can drive a monitor in HDR (HDR10) with `hdr: true`, and set how bright ordinary content's white is there with `sdr_white` (203 cd/m² by default). It is off by default and used only where the monitor's EDID takes PQ and its connector scans out in 10 bits. The SDK's config types gain both fields, and Settings reads profiles that set them instead of refusing them.
- 1cbbfb5: `Button` takes `label` on a text button as a longer name, such as "Forget Codex", and still draws it as text. Only an element child makes an icon-only button. Settings' Agents page draws Sign out, Forget and Stop with their padding again.
- 94e5909: Settings reads every key the compositor reads, such as `input.mouse`, `input.touchpad` and `terminal`, instead of refusing the config. Its schema is now `@domicile-desktop/sdk/config-schema`, a Zod schema generated from the compositor's config with its defaults filled in.
- e821d1f: A display profile can turn on adaptive sync (variable refresh rate, FreeSync, G-Sync Compatible) per monitor with `adaptive_sync: true`. It is off by default, asked for only where the monitor and driver report support, and retried without it when the driver refuses the modeset. The SDK's `Display` gains `adaptiveSync` (`unsupported`, `off` or `on`), which says what the hardware is doing. Settings now reads profiles that set `refresh` or `adaptive_sync` instead of refusing them.
- 539ce11: An agent that signs in, such as claude.ai, no longer asks for a code: its page waits while the desktop asks "Let Claude sign in to your desktop?", and **Allow** signs it in.
- 4b89923: Settings' Profiles page pads each profile's card the way the other pages' cards are padded, lists the default profile first and the default private one last, and gives extension names more room.
- 04baee9: Settings' Displays page can turn on HDR for each monitor in a profile and set
  how bright everyday content looks while it's on. On a narrow window, each
  monitor's settings stack into labeled lines.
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

## 0.1.2

### Patch Changes

- af7415e: Hide the pointer while typing and after a pause in pointer input, with `theme.cursor_hide_when_typing` and `theme.cursor_hide_after_ms`. The next pointer move, click, scroll or touchpad gesture shows it again.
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
  - @domicile-desktop/react@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/react@0.1.1

## 0.1.0

### Minor Changes

- 44d0983: Switch keyboard layouts at runtime. `input.keyboard.keymaps` lists named keymaps; the first is the one the desktop starts on. The `keymap next` and `keymap <name>` commands switch every keyboard and show a toast, and the new `Keymap` bar item, in the default bar left of the theme toggle and on the lock screen, shows and switches it. The item's list and the toast show xkb's name for each layout. A switch lasts until the desktop restarts. The shell option `keymap.hideDefault` hides the item on the first keymap, and the Settings app's Keyboard page edits the list.
  
  The component library adds `ChoiceRow` (`RadioRow`, `CheckboxRow` and `ChoiceList`), the screenshot picker's rows as a component, and `ChoiceToast` takes a `detail` line.
- 93f015d: A page can ask for window management, local fonts, idle detection and automatic downloads. The shell asks the user, and Settings and the site panel show each.
- 33444d9: Settings has a Site data page: each site that stores cookies or other data, its size, and a button that removes it.

### Patch Changes

- bafd922: Settings and History show their icon in title bars and the screenshot and screen recording pickers. The pickers also show each browser window's site icon.
- e455955: `domicile open <file|folder|url>` opens anything: a web link in a browser window, anything else with its type's default from `mimeapps.list`, supertypes counted (a `text/plain` default opens Markdown and source code). `domicile open --app <url|module>` opens a site or app module as an app. Domicile's `xdg-open` and the launcher's Enter run it, so apps, terminals and the launcher agree. `open-url`, `open-app` and `run-app` are gone: use `open` and `open --app`.
- c03a44b: New `@domicile-desktop/react`: `mount(App)` makes a shell's `Shell` or an app's `main`; `<DomicileProvider>`, `useDomicile`, `useAppDomicile`, `useWatch`, hooks for windows, displays, appearance, session and portals, and `<FakeDomicile>` for tests. The simple shell and the History and Settings apps mount with it.
- ab2d2f0: The engine hands `Shell` the typed `Domicile` and an app's `main` the `AppDomicile`, built by the SDK's layer, which the engine bundles. Shells and apps no longer call `desktop()`/`appDesktop()`. The SDK drops `system()`, the portal watch helpers and `./appearance` from its public API; use the `Domicile` namespaces.
- e42226f: `theme.force_dark` names sites, such as `mail.google.com`, that the browser draws dark with Chromium's automatic dark mode while the theme is dark, for sites with no dark theme of their own.
- 75b9403: Ghost and other buttons in Settings, History and the site lose the outline they drew when not focused. The preset now sets the page's color scheme, light or dark, so packages no longer replace its `html` rules. A switch in Settings says "Off" when it is off.
- fccc784: Automatic brightness and a night light, as on macOS. The backlight follows the room's light from iio-sensor-proxy and learns from the levels the user sets. The night light warms every monitor from sunset to sunrise in the time zone's city, or on custom hours, with a switch in the brightness popover. Both are on by default and set in the Settings app's Shell page or under `shell_options`. Shells set the color temperature with `domicile.displays.setColorTemperature(kelvin)`.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- 2fe5852: Everything that took `system(domicile)` takes `desktop(domicile)`, or the namespace it calls.
  
  - SDK: `keyboard.keymaps` and `keyboard.selectKeymap`. `watchMenu`, `readIconTheme`, `watchIconTheme` and `previewFile` take `{ dbus }` or `{ files }`. `MenuSystem`, `IconThemeSystem` and `PreviewSystem` are `MenuDesktop`, `IconThemeDesktop` and `PreviewDesktop`.
  - system-apps: functions take `AppsDesktop` (`./apps-desktop`). `./fake-system`'s `fakeSystem` is `./fake-desktop`'s `fakeDesktop`.
  - component-library: `AppChooser`'s `system` prop is `domicile`; `PortalDialogs`' `systemOf` is `desktopOf`, and its `host` is a whole `DomicileHost`; `systemFolders` is `desktopFolders`, over `domicile.files`; `usePictureUrl` and `useApps` take `domicile.files` and `AppsDesktop`.
- 0bd0d2a: The desktop draws its text in Inter, which ships with it, instead of the computer's default sans-serif face. The manganese `font` option picks another installed face.
- Updated dependencies [bafd922]
- Updated dependencies [fe90bca]
- Updated dependencies [77fd631]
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
  - @domicile-desktop/react@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/sdk@1.0.0
