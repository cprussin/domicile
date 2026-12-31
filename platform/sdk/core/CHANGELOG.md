# @domicile-desktop/sdk

## 4.0.0

### Major Changes

- e8f1f41: Extensions are switched on per profile. The Settings app's Extensions page has no switch: it shows the profiles each extension is on in, with **Choose profiles**, shows its settings while it is off, and asks which profiles a folder just loaded goes on in. The tray's menu switches an extension the config lists by a temporary change of the profile's list, until the desktop restarts. The Profiles page does the same on a read-only config, and on one it writes changes the file's list in one click; either way it shows "Changed from your config" with Reset. The SDK drops `extensions.setEnabled`; `browser.setExtensionEnabled` switches through the config where the config sets it, and `browser.changedExtensions` and `browser.resetExtension` show and end those changes.
- c9c4826: `domicile screen-record --display`, `--window` and `--area` record with no picker, with `--no-sound`, `--microphone`, `--own-track` and `--seconds`, through the `screen_record` system call's `scripted`. The picker's answer takes `seconds` too: `PortalAnswer.ScreenCast(sources, { microphone, seconds })`.
- cb357cb: `domicile.pointer.warp(x, y, onlyOver, unlessOver)` moves the pointer only while it is over one of the `onlyOver` boxes and not over `unlessOver`; the engine checks. `onlyOver` is required. Manganese passes every other shown window's frame, so switching tabs or moving focus with the pointer over the top bar no longer warps it.

### Minor Changes

- e8f1f41: A shell makes temporary changes to the config with `domicile.config` (`setOverride`, `resetOverrides`, `overrides`), over the engine's new `changeConfig` and `configoverrides`. Each change says what the file has under it (`written`). An extension's site and file access are set in every browser profile, and one the user installs starts off in every profile, for the shell to ask where it goes on.
- 4809bee: Shells see agents' seats: `domicile.seats` lists each agent seat (name, pointer, focused window, held and taken windows) and takes a window from an agent or gives it back, and each window's `heldBy` names the agent seat holding it. `useSeats()` follows the list in React. A window the user takes from an agent stays theirs until given back.
- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 79d8d48: `idle.ignore_pointer_motion` blanks and locks whether or not the pointer moves: its motion holds off neither timeout and lights no dark screen. Keys, touches, clicks and scrolling still do. For a mouse that reports motion by itself. The engine says whether each input was a key, a touch, pointer motion or another use of the pointer, and reports the rest however much the pointer moves.
- 786360e: Browser windows no `<webview>` shows, or whose `<webview>` is not rendered, have their pages unloaded while the computer is short of memory, much as Chrome unloads tabs, and load again when they are shown. Shells get `isDiscarded` on a window, `browser.discard(id)` to unload one by hand, and `browser.on("memoryShort", …)` to decide themselves which go.
- 1726356: `domicile.effects.register(name, { sksl, outset })` registers a shader effect for `domicile-shader()`, resolving with the effect, which says how many numbers it takes, or with the compiler's error. `effects.on("lost")` names an effect a GPU hang dropped.
- a600e5f: The SDK exports `gesture-binding` and `desktop/gestures`, so a shell that
  handles its own keys can parse, grab and match gesture bindings as `bindKeys`
  does.
- 2a2328a: A shell command that acts on a window takes `--window <id>` after its first word (`domicile send-shell move --window <id> right`) and runs on that window, not the user's focus, and an agent's `send_shell` takes one for a window its seat holds, so an agent can move its own window to another workspace. A shell marks such commands `window: true` in `bindKeys`' `commands`, and `onCommand` gets the window as its second argument.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 9e97085: `files.watchDevices(subsystems)` hears the kernel's device changes (netlink
  uevents, and link changes for `net`). The hardware and network-interface
  watches reread `/sys` only on a change instead of every 5-10 seconds.
  `sdk-react`'s `watchPresence` is replaced by `followDevices`;
  `watchInterfaces` no longer takes an interval.
- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
- 962d6ae: The engine acts on the lists' `$redirect`, `$removeparam` and `$csp` rules, blocks a server's redirect to a blocked address, finds a tracker behind a CNAME by its canonical name, as Brave does, and keeps each list as long as its `! Expires:` says. The config's new `browser.block_in_electron_apps` blocks in Electron apps' pages too, in Standard. Carried from #2662 by lillecarl.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
- 014cd90: A shell can label a page's links and controls for the keyboard, as Vimium
  does. `browser.hintTargets(id)` lists those a press would reach, in the page's
  iframes and shadow trees too, and `browser.pressTarget(id, ref, { newWindow })`
  presses one as the user's own click does.
- f10bcbf: `FakeDesktop` (`@domicile-desktop/sdk/fake-desktop`) is a desktop for a shell's tests with every name as it is on `domicile`. It answers calls, such as `apps.installed`, with what the test says.
- 6dd0c95: The SDK has `@domicile-desktop/sdk/sysfs` (`SysfsDesktop`, `sysfsEntries`, `sysfsLine`, `anyOf`) for reading `/sys`, and `@domicile-desktop/sdk/streams` (`eachOf`) for following a stream to its end. `system-audio`, `system-battery` and `system-bluetooth` no longer export their own `SysfsDesktop` from `./hardware`; take it from `@domicile-desktop/sdk/sysfs`.
- c76af17: The engine takes the tracking out of a link from one site to another: in
  Standard, click ids such as `fbclid`, `gclid` and `msclkid` (Brave's list);
  in Strict, the `utm_` campaign parameters too. Off keeps everything. Each
  profile's new `protections.remove_tracking_from_links`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch.
- 7a54c77: Ctrl and a letter in browser windows, History, Settings, Scanner, lists and the screenshot dialog works on a keyboard layout without Latin letters, by the key's place on a US keyboard. `shortcutKey` in `@domicile-desktop/sdk/shortcut-key` does the same for a shell's own shortcuts.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- 8fa0909: A shell can cast silently: `casting(domicile).start(backend, target, mode, { silent: true })` sends the picture alone, for a room that hears the desk on a speaker of its own. The engine's Google Cast then mirrors the desktop without its sound (`startCasting(id, silent)`), and the ScreenCast portal names no sound node for the picture's stream (`PortalAnswer.ScreenCast`'s third argument). A silent cast's share picker answers silently too. A Miracast backend refuses a silent cast: its service always sends the speakers' monitor.
- 2285afe: A `<webview>`'s `nextMatchCount(selector, count)` and
  `browser.nextMatchCount(id, selector, count)` answer how many elements match
  once that is no longer `count`, heard by a MutationObserver in the page rather
  than read on a timer.
  The Google Messages item and inbox follow their unread count with it instead
  of reading it every 5 seconds, and `Inbox.Window`'s `countUnread` gets
  `nextMatchCount`.
- 0dce021: `sleep(ms, signal)`, from `@domicile-desktop/sdk/sleep`, waits between tries and leaves nothing behind. The sound, battery and Bluetooth watches kept a listener for every try, so memory slowly grew on a computer without that service.
- 34f4903: A shell lists and runs extensions' commands and menu items: `extensions.commands`, `on("commandPressed")` and `runCommand()` for `chrome.commands`, `extensions.menu()` and `runMenuItem()` for the items an extension adds to its action's menu, and `extensionItems` and `runExtensionItem()` on a page's context menu event.
- b34ed91: `casting(domicile).resume(backend)` lists the casts a page before this one started, and the cast bar item calls it. A `CastBackend` may have `resume`, and the Miracast service answers `Casts`. `engineCast` is one backend per desktop and mode.
- fc566f5: The engine hides cookie banners and blocks the scripts that show them, with the config's new `browser.cookie_banner_lists` (the EasyList Cookie List and uBlock Origin's cookie notices unless set), in each profile whose new `protections.hide_cookie_banners` is on, which it is unless set. A shield turns it on or off for a site or a window as `hideCookieBanners`, and Settings › Privacy has a switch for it.
- c0d8052: A `<webview>` reports how its page blocks ads and trackers and how many of its requests were blocked (`privacySite`, `blockAdsAndTrackers`, `blockAdsAndTrackersSetFor`, `blockedCount`, `domicile-site-privacy-change`), and `setBlockAdsAndTrackers(mode, "site" | "window")` changes it for the page's site, kept in its profile, or for its window until it closes.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
- f9a241c: `watchProperties` in `@domicile-desktop/sdk/desktop/dbus-properties` watches a D-Bus object's properties: what it read, then each change to them, read again after a compositor restart. The battery and the ambient light sensor watch theirs with it, and the sensor reports a level only when it changes.
- 90e1c93: `domicile.effects.register` takes `mesh` and `vertex`, `images` by URL, and `outset: "screen"`. The registered effect's `update(element, arrays)` sets its array uniforms for an element.
- bd6ceb4: The engine hides the device's details from pages, as Brave farbles them: a
  canvas's exported pixels, what an `OfflineAudioContext` renders and
  `navigator.hardwareConcurrency` come out a little off, the same way for one
  site all session and differently for each site and each start. Off reads the
  truth. Each profile's new `protections.hide_device_details`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch, "Hide your
  device's details".
- 8fa0909: An Extend cast streams its own virtual monitor through viz instead of the ScreenCast portal, so its frames stay on the GPU. `engineCast` passes the monitor's output to `startCasting(id, silent, output)`, and a cast that names its output makes no portal claim. The engine waits up to 10 seconds for a new monitor to reach its screen, and a monitor that does not show in that time fails the cast with a reason.
- 83d6c24: `@domicile-desktop/sdk/desktop/dbus-properties`: `allProperties` reads a D-Bus object's properties with `Properties.GetAll` and parses them, and `variant` reads a `v` as its value. The network and Bluetooth packages use them in place of their own copies.
- 0317ce5: Pointer lock and confinement come with the SDK. `followPointerLock`,
  `lockFor` (`@domicile-desktop/sdk/pointer-lock`) and `confinementAsk`,
  `confinementBoxes` (`@domicile-desktop/sdk/pointer-confinement`) grant them to
  the window with the keyboard, whose client asked. `usePointerLock` and
  `usePointerConfinement` are in `@domicile-desktop/sdk-react/pointer-lock` and
  `@domicile-desktop/sdk-react/pointer-confinement`;
  `@domicile-desktop/manganese-window-management/usePointerLock` is gone. The
  simple shell locks and confines the pointer for games and VM viewers.
- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.
- 20fe2b7: Settings and History follow the desktop's accent color, contrast and reduced motion, live. An app module does the same with `followPortalAppearance` from `@domicile-desktop/sdk-component-library/portal-appearance`, which replaces `followReducedMotion`, or reads the values with `watchPortalAppearance` from `@domicile-desktop/sdk/portal-appearance`.
- 78733ca: The default `browser.scriptlet_resources` is now uBlock Origin's scriptlets and the stand-ins its `$redirect` rules answer a blocked script, image or frame with, built and published by CI as `ublock-origin-resources-<version>` and pinned by their sha256.
- 24f66a6: Domicile's D-Bus names are under `com.domicile_desktop`: Miracast is `com.domicile_desktop.Miracast1` (was `net.domicile.Miracast1`) and the screen-cast picker is `com.domicile_desktop.ScreenCast` (was `org.domicile.ScreenCast`).
- 7867395: Screen Record records a microphone: the default one or one by name, mixed into the sound or on its own track, picked in "Record your screen" and remembered for the next recording.
- 014cd90: A shell can fill an app's login from the user's password manager:
  
  - `windows.loginForm(appId)` and `windows.fillLogin(appId, login)` find and fill the login form of a GTK or Qt app.
  - A `<webview>`'s `loginForm()` and `fillLogin(login)` do the same for an Electron app or a page.
  - A `<webview>`'s `askForLogin(request)` shows a login form for the password manager's extension to fill, and answers what it filled.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- 014cd90: Extensions can move a tab into a window of its own (`windows.create({tabId})`, as Vimium's `W` and Detach Tab do) and between windows (`tabs.move` with a `windowId`), without reloading its page. `chrome.windows` and `chrome.tabs` events fire as in Chrome. A browser window's `extensionWindow` is the window an extension made for it, or `null`.
- 082ddd7: The engine runs the scriptlets filter lists name with `##+js(...)`, in the page's own world before any of its scripts, from the config's new `browser.scriptlet_resources`: uBlock Origin's scriptlets unless set, built and published by CI and pinned by their sha256, and `null` runs none.
- 343876f: The engine blocks ads and trackers in every website's page, with adblock-rust and the config's `browser.block_lists` (EasyList, EasyPrivacy and uBlock Origin's filters unless set) plus the user's `browser.block_rules`. Each profile's `protections.block_ads_and_trackers` is `standard`, which blocks other sites' ads and trackers, `strict`, which blocks a site's own too and is a private profile's default, or `off`. Settings › Privacy chooses it per profile.
- 9e7b2b6: `FakeDomicileHost` (`@domicile-desktop/sdk/fake-host`) is gone, and `<FakeDomicile>` takes only a `FakeDesktop`: use `@domicile-desktop/sdk/fake-desktop`. `@domicile-desktop/system-backlight`'s `answerSystemCalls` is `answerBacklight`.
- 2759ed8: `@domicile-desktop/sdk/pointer-constraint` names what a client can ask of the
  pointer (`PointerConstraint`, from the generated wire schema). The simple shell asks for the passphrase on
  a locked desktop, and a conformance test checks what it answers of each ask
  the SDK lists.
- bb1ebae: Settings and History follow the token overrides in the config's
  `shell_options.theme`, live. The compositor serves them to apps as
  `com.domicile_desktop.appearance`'s `theme-overrides` in its Settings portal.
  An app module applies them with `followThemeOverrides` from
  `@domicile-desktop/sdk-component-library/theme-overrides`, or reads them with
  `watchThemeOverrides` from `@domicile-desktop/sdk/theme-overrides`.
- 8fa0909: A screenshot can be marked up before it's saved or copied: pen, highlighter,
  arrows, boxes, circles, text and hiding (a solid box). **Mark up** in the picker draws on the
  pick; **Select on screen** shows the tools beside the area. The shell answers
  `PortalAnswer.ScreenshotMarkedUp(png, copy)` with the picture it drew.
  `ToggleGroup` picks one of a few options. `RegionPicker` takes `markup`, a
  layer drawn in the area and tools beside it.
- 8fa0909: A shell can be the desk's on-screen keyboard. `keyboard.screen()` makes the page the seat's input method and tells it the focused editor's purpose and text; `keyboard.typeOnScreen()` commits text into it, and `keyboard.tapOnScreen()` taps a named key.
- e1b32d7: `browser.block_lists` is, unless set, every list uBlock Origin turns on by default: EasyList, EasyPrivacy and uBlock Origin's filters as before, plus uBlock Origin's Privacy, Badware risks, Quick fixes and Unbreak, and Peter Lowe's list. More ad networks' popups and ads are blocked, and scam and malware sites with them.
  
  A block list's address can end in `#hosts-only`, for a list trusted only to name hosts to block: the engine reads its `||host^` rules and nothing else, not its exceptions, element rules, scriptlets, `$redirect` or `$csp`. Peter Lowe's list, a hosts list, is read that way.
  
  The engine no longer crashes on a list rule that names a uBlock Origin entity, such as `$to=amazon.*`, which uBlock Origin's Privacy and Badware risks lists hold: it asked Chromium's registry about `amazon.*` as though it were a host. Nor does it crash on one that names an IP address, as `$to=1.2.3.4` does.
- dfd68de: The icon theme, windows' and menus' icons and Miracast TVs are read again when the desktop unlocks. A page loaded while locked kept `hicolor` icons and listed no TVs until a reload, and a TV list that changed while locked stayed empty.
  
  `watchAcrossLocks` is in `@domicile-desktop/sdk/desktop/session`; `@domicile-desktop/system-network/across-locks` still exports it. `followIconTheme` and `miracastCast` also take the desktop's `session`.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.
- 6dd0c95: `@domicile-desktop/sdk/system-message` exports the schemas of the compositor's answers to system calls (`systemReplySchema`, `systemEventSchema`, `systemEndSchema`). The e2e harness takes them from there instead of keeping its own copy, which had fallen behind: it now reads `real_path`, a cast's `preview` frame, `sent` output and the `agents` reply.
- 737071c: Bluetooth and the network no longer show what a service that crashed last said, and are read again, with the battery and the light sensor, once it is back. Wi-Fi shows once NetworkManager or iwd starts, however late. `matchService` hears a D-Bus service's signals, and it stopping and starting.
- 014cd90: A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.
  
  - `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
  - `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.
- c62c1b2: Meta+Shift+T (`reopen`) brings back the window closed last, where it was: a browser window with its history and profile (`browser.restoreClosed`, `domicile.restoreClosedBrowserWindow`), an app's window by relaunching the app. Meta+T opens the launcher.
- 2af23a9: Shells can follow the pointer: `domicile.pointer.follow(onMove)` calls `onMove` with the pointer's place, at most once per frame, until the function it returns runs. The engine sends nothing while no one follows, and only the shell can follow.
- 5aa6c72: `previewFile` lists a directory's subdirectories first, and says how many files and subdirectories it holds in `holds`, which the launcher shows.
- 90e1c93: A window says where it came from: `launchedFrom` names where the launch it answered started, as `launch(argv, from)` named it, and a browser window's `opener` is the window whose page opened it. A closed window's last frame stays while its `<app>` is in the page, up to 10 seconds.
- 76a52f9: `domicile debug-pipe <name>` lets a script such as Playwright drive the desk's browser windows over the DevTools Protocol, once the user allows it full control. The config's `agents.debugging` turns it on; it is off by default, and turning it off stops the scripts in.
- 7839ab1: Shells can ask where the pointer is: `domicile.pointer.position()` resolves to the pointer's place in the shell page's CSS pixels, or `undefined` when it is off the desk. The answer is right over a browser window's page too.
- e3d7275: `onPage("displays", …)` in a shell's options shows an option or a group on that
  page of Settings. Manganese's are now on Appearance, Displays and Keyboard;
  options that name no page stay on Desktop options.
- 014cd90: A double click on an Electron app's message box answers that box alone. A box lists an `id`, which `browser.answerMessageBox` takes as its last argument.
- 68fe399: `domicile open --agent <session> <url>` opens a new browser window held by the agent's seat, listed with `agent` so the shell opens it without the user's focus; the engine's `open_url` answers with the window's id. Manganese opens a window an agent holds in a group of its own beside the user's. `domicile list-windows` gives browser windows `focused` and `size` from the engine's new `browser_windows` command.
- ebfa98f: A shell command an agent sends names the agent's seat (`onCommand(args, window, agent)`), and `ShellCommandHelp.agent` marks a command an agent runs on its own desk. In manganese, an agent's `workspace <name>` makes that workspace the agent's own: every window it opens opens there, and no screen changes.
- 55d3d53: Each protection beside a page's ad blocking, hiding device details and removing tracking from links, turns on or off for the page's site or its window with a `<webview>`'s `setPrivacyProtection(name, on, "site" | "window")`, and reads back with `privacyProtections()` and `privacyProtectionsSetFor()`; every protection is off where ad blocking is. The engine's `site_privacy` lists a site's protections beside its mode and `set_site_privacy` takes `protections`, and Settings' Sites you changed lists and clears them.
- 014cd90: Change the keys of an extension's commands, or clear them, in Settings › Extensions or with the config's `extensions.settings.<id>.commands`: keys by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. Keys the desktop or another command holds are refused, and the command says who has them.
- a584760: The config reads its theme and display rotations as the wire's own `Theme` and `DisplayTransform`, so the two cannot drift. In `@domicile-desktop/sdk/config`, `ThemeMode` is now `Theme` and `Transform` is now `DisplayTransform`, and `@domicile-desktop/sdk/config-schema`'s `themeModeSchema` and `transformSchema` are now `themeSchema` and `displayTransformSchema`.
- aecbd9d: `domicile completions` asks the shell for placeholders only it knows: `bindKeys` takes `onComplete(args)`, which returns the words that can follow. Manganese completes its workspace names after `workspace` and `move container to workspace`.
- cc0a855: `engineCast(googleCast, mode)` takes the mode an extended desk casts at on every Google Cast TV. The default stays 1080p60.
- d529513: A `theme` option overrides a shell's Panda tokens at run time:
  `option.theme` in the SDK, `applyThemeOverrides` in the component library,
  and `runManganese({ theme })` and `shell_options.theme` in manganese. The host
  checks `theme` values the Settings app writes, and the Settings app shows a
  `theme` option as set in the config file.

### Patch Changes

- b166eff: An agent seat holds every window its agent used, by its seat or by ref, until the agent leaves or the window closes, so the shell marks each. `domicile hold-window --agent <session> <id>` holds one; the MCP server's `browser_` and `app_` acts run it before they act.
- b204582: A Miracast cast ends when `domicile-miracast` stops, and its virtual monitor goes with it. TVs on the LAN are found again after Avahi restarts or starts late.
- 28da570: The engine reads the compositor's agent input, input method, extensions and browser profiles lines with the reader generated from the protocol too, rather than with readers of their own.
- 014cd90: An async `Shell` that rejects says why, on the screen if it has drawn nothing.
  Listening for an event a namespace doesn't have names those it has.
- 0e036c0: Enter in the launcher on a file no app opens asks which of your apps to
  open it with, instead of saying none can. `apps.openers` offers every listed
  app that takes a file for such a file, and `AppChooser` takes a `note` over its list and
  `filterable` for a box that filters it.
- 8fa0909: A `<webview>`'s `frozen` stops its page drawing while the view keeps drawing the page's last frame, scaled with the element.
- 8fa0909: File reads and writes, process streams, tray menu icons and audio cover art
  encode and decode base64 natively instead of one byte at a time.
- 014cd90: A shell can find the element at a point of a window's page, let the user pick one with the mouse, and outline elements as the page moves.
- 432551b: Settings and History talk to `domicile-app-host` through types and parsers generated from its schema, which domicile-launch derives from its own types, rather than each app's own copy of what the host answers.
- aaea8da: Meta+drag moves a window and Meta+right-drag resizes it even when the button is pressed together with Meta or just after it. A press made with Meta held, and its drag and release, now reach the shell's page over a `<webview>` instead of the page in it.
- e6e624b: Easier to read and to press. A new `dangerFill` token colors `danger` buttons, the same red in both themes and dark enough for white text, and `warning` is a step darker in light mode. The default browser profile is a darker teal, `#0f766e`. A tab strip's buttons are 24px square instead of 20px.
- 965e277: A program that sends the desktop a key, size, scale, refresh rate or wait far out
  of range no longer crashes or freezes it. A virtual monitor's scale goes from
  0.01 to 100.
- 07fbb13: `DomicilePictureInPictureVideo.position` is where the video is as you read it, so a shell that reloads or draws its float again shows the right time.
- 2243710: An Electron app's IPC with its pages, its message ports and `executeJavaScript` go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The schema generators now write the schema `true`, any JSON value, as `unknown`.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 2af23a9: `browser.pressTarget` presses nothing once the page or iframe its `ref` came from shows another document, and `view.loginForm()` finds no form in another site's frame that has no https address. A script connected through `domicile debug-pipe` can no longer turn off certificate checks.
- c0ef8aa: An Electron app's menu bar, popup menus and message boxes go to the engine as lines its schema names, so the engine reads them with the generated reader rather than a parser of its own. The wire's C++ generator now declares ahead a struct that a list in it holds, as a menu entry holds its submenu.
- d1859af: `addEventListener` types an `<app>`'s events with their `detail`, on the
  element and on `document`.
- 3415e55: The default `browser.scriptlet_resources` is `ublock-origin-resources-1.77.4`, uBlock Origin 1.77.4's scriptlets with those that need a trusted list kept, carrying `permission` `1`.
- dfd68de: A Miracast cast ends when the compositor restarts, and the TV is told to stop. The cast could stay listed, with notification banners hidden, until a reload.
- c8a08d4: - `Popover`, `ModalDialog` and `Autocomplete` lists ease to their content's height instead of jumping.
  - A `LeavingRow` grows from no height as it arrives, moving the rows below smoothly, and sliding in or out no longer scrolls its list sideways.
  - `FakeDomicileHost` clears downloads not in progress on `clearDownloads()`, as the engine does.
- 7e55522: An Electron app's page input, sound, menu-shortcut and user-agent requests, and what the engine says of its page (console messages, preload errors, cursors, held keys and mouse events, input events and the rest), go both ways as lines the wire's schema names. The engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator gives each struct a member-by-member `==`.
- 2af23a9: A D-Bus match goes on after its bus restarts. It streams `Listened.Missed()` once it has joined the bus again.
- 2af23a9: A window gets only the key events the browser dispatches.
- 0e521a4: `miracastCast` asks for the TVs again when `domicile-miracast` stops, which starts it again, and when it is back. The list went stale.
- 0a21903: The packages load in Node and type-check under TypeScript's `nodenext`: their
  imports name each file in full, and `sdk-vite` ships JavaScript. Vite and Vitest
  work under Node, not only Bun.
- 395b9ed: `@domicile-desktop/sdk/desktop/effects` exports the shader effect types: `ShaderEffect`, `ShaderEffectMesh`, `RegisteredEffect` and `Effects`.
- a2ee0c9: `defineOptions` names the option whose default it refuses, and why, in a line.
- 28da570: The engine writes its own lines to the compositor with a writer generated from the compositor's protocol, and a check fails a line read or written by hand where the generated code has it.
- 3838b39: `pressesAccelerator` and `acceleratedBy` match a letter, digit or punctuation
  key by what the keyboard layout types, as Chromium does, so Dvorak's Ctrl+F is
  the key marked F. A non-Latin layout's key still matches by its place on a US
  keyboard.
- 80db3ab: - A `lock.pam_service` this computer lacks no longer stops the desktop from locking: the `domicile` service is used.
  - A locked desktop switches only between the config file's keymaps, and an edit of them waits until it is unlocked.
- 86b0209: An extending cast answers the second ScreenCast request Chrome's Cast mirroring makes, so a cast to a Google Cast TV no longer ends two seconds in.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.
- 40a7dab: A `<webview>`'s `favicon` off the web, such as an extension page's, is a PNG `data:` URL, so the shell can draw it.
- e011b27: An Electron app's page calls, and the results and DevTools events that answer them, go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator carries a JSON object open to any key as a `base::DictValue`.
- 2c43780: `shell-wire-enums.ts` exports `pointerConstraintSchema`, the pointer constraints a client can ask for, generated from the protocol. It is a file of its own so the engine's layer, which bundles `wire-enums.ts`, does not change.
- 985afe5: A `<webview>`'s login form takes its username from the password's own form, and never from a search box.
- ee26dd2: The engine's and the SDK's lists of cursor shapes, display rotations and themes are generated from the compositor's protocol, so none can drift from the others.
- 00a880a: An Electron view's `webContents.focus()` no longer raises its window, so Claude
  Desktop stops taking the window back from a tab the user just picked.
- 44f5935: The SDK reads portal requests and writes portal answers through schemas generated from the compositor's protocol, so the two cannot disagree.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- bf2bb87: What the engine says of an Electron app's sessions (session call results, cookie changes, preconnects, service worker changes, loaded dictionaries and GPU updates) are lines the wire's schema names, so every line the engine sends an Electron app now is. A service worker's changes come as `service_worker_running_status`, `service_worker_registration_completed` and `service_worker_console_message` rather than one `service_worker` line. electron-host checks the cookies `cookies.get` gives against the schema. The zod generator reads an `int64` integer.
- a58dc45: `startup.commands` run once at login. A compositor that replaces a crashed one starts again only those the crash took.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 330a48e: A browser window gives the keyboard back to the page or Electron view that had
  it, and a view's `webContents.focus()` asks for the keyboard in that view.
- 014cd90: A tray menu with an item type or toggle the SDK does not know shows it as a plain item. A layout that cannot be read shows "Menu unavailable" until the application sends one that can. Either kept the menu from opening until a reload.
- 91fdd54: A program started without an environment of its own counts as reading every variable (`env` `{}`), as the runtime sandbox will count it. The Electron runtime starts its desktop programs from one file, and the policies list each start that inherits the environment.
- c281842: While your desk is extended onto a Miracast TV, an app that starts sharing gets its share picker.
- 785ce77: A broken song no longer keeps its preview reading for good.
- d1cd0a1: A chord bound to no action, such as `nightLight` in place of `nightLight()`, is logged and left out, and `domicile send-shell` and `domicile list-bindings` keep working. `runManganese` logs an option it doesn't have.
- abaae39: The engine reads the compositor's lines with a reader generated from the compositor's protocol, so the two cannot disagree on a line's shape. A malformed line is now dropped whole and logged, where one bad entry in a list used to be skipped quietly.
- 3e5a295: An Electron app's session calls (cookies, storage, caches, the user agent, DNS and shared dictionaries) go to the engine as lines the wire's schema names, read with the generated reader, and electron-host's type for them is generated. The C++ wire generator reads and writes a tagged union flattened into a line, as a session call's `method` is.
- 8de878a: Code reaches the page's globals by name instead of handing them around: a
  logger calls the console, the shell reads its pixel ratio and the history
  app listens for focus on the window directly, and an Electron app's
  `app.commandLine` reads the command line it was given. Nothing changes in
  what is shown or read. A read of a member Electron's typings don't list,
  on an object an Electron app gets, no longer logs a warning.
- 014cd90: Browser and app windows say which renderer process their page is in: `pid` on each of `domicile.browser.windows`, and `PID` in `domicile list-windows`.
- 089b085: Each browser profile has `protections`, all on unless the config turns one off: it blocks third-party cookies, sends Global Privacy Control, and hides the local IP address from WebRTC. Settings › Privacy switches them per profile.
- b977b8a: A `domicile send-shell` command that a shell's `onCommand` throws on fails with the reason, and the shell hears the next one. One throw ended them all.
- ada1d03: Every call on `domicile` shows its docs in the editor, `apps`, `files`,
  `windows.setStates` and `session.idleAfter` included, and they name what a
  shell calls instead of the SDK's internals.
- 12b97e0: The SDK reads the compositor's system call answers, its `portal_requests` push and its `config_overrides` answer with schemas generated from the wire's schema, rather than ones written by hand. The zod generator writes single lines of a union for that, so a page still bundles only what it reads. A system answer's missing value is now `undefined` rather than `null`, as the rest of the wire reads it.
- 0f3235c: An app's Plus and Ctrl+Shift+digit accelerators run on layouts where + has its own key or Shift types a symbol on the digits, such as German.
- 75e8028: The engine's names for what a `<webview>` reports and takes (security levels,
  crash reasons, page failures, file chooser modes, context menu actions,
  permissions, prompts, pickers, sign-in steps, dialogs and more) are generated
  from the SDK's lists, so the two can no longer disagree.
- 7a54c77: `openedByMnemonic` finds a menu whose access key is not a Latin letter, such as Alt+Ф for `&Файл`.
- 2af23a9: A process's `exited` and a watch's `ended` settle after the shell cancels their stream. They stayed pending, and an uncaught error was logged.
- 3e5e3ff: `FakeDesktop` throws on an event the desktop doesn't have, opens a browser
  window with an empty profile in the default one, and ends a share on
  `browser.stopSharing`, as the desktop does.
- d844b7e: A key an application holds as a global shortcut can be typed on the lock screen: `fireGlobalShortcuts` gives every chord back while the desktop is locked, and takes `session`.
- 0d2c667: `previewFile` reads ID3v1 tags, ID3v2.4 tags whose frame sizes are plain numbers, covers that name no picture type, and covers up to 8 MiB.
- 3cc9d3d: Export `@domicile-desktop/sdk/desktop/effects`, for the `Effects` and `ShaderEffect` types.
- be671b8: The engine reads `domicile`'s commands and writes its replies with code generated from the command socket's schema, which domicile-launch derives from its own types. A refusal for a malformed command names the field that is wrong.
- 96b06ae: The desktop's error log no longer fills with a shell's ResizeObserver loops and `[object Object]`, and Electron apps follow logind on the system bus. `easeHeight` starts easing as a popup's content changes, before layout, rather than resizing it while a ResizeObserver answers; the SDK's `logger` writes objects as JSON and errors as their stacks; electron-host waits on the bus with `GetId`, which the system bus's policy allows, not `Peer.Ping`.
- 851be50: An Electron app's hidden menu items keep their shortcuts, as in Electron: `appMenuShortcuts` from `@domicile-desktop/sdk/app-menu-shortcuts` reads them for `acceleratedBy`. `CmdOrCtrl+Plus` matches Ctrl+Shift+= on a US keyboard, and an accelerator such as `CmdOrCtrl+?` works and shows its keys.
- 2af23a9: Filling an app's login is safer:
  
  - `<webview>`'s `fillLogin()` types only in the page `loginForm()` found the form in. After the page goes to another site it resolves `false`.
  - The login form `askForLogin()` shows waits for the user's own edits to be submitted: a click on another field, a drop, a cut or an undo no longer sends it half done.
- 5360822: A download that comes unencrypted, such as from a router's page, asks whether to save it and finishes. The `domicile-prompt` is `file-insecure`.
- cd7e775: `domicile --agents-full-control` lets every agent that asks in with full
  control, with no dialog, for a desk nobody can answer it on. Only the command
  line that starts the desk sets it. The launcher warns, the compositor logs each
  agent it lets in this way, the SDK reads it as `portals.agentsFullControl`, and
  manganese's bar shows an outlined "Agents: full control" pill the whole time.
  Stopping any agent ends it until the desktop restarts.
- 3d00b21: `HTMLAppElement` has `frame`, and `<app frame>` takes the number `DomicileWindow.frame` is.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- 836230d: The security gate now bundles the engine's `domicile_layer.js` from the SDK's sources itself, with main's copy of the SDK's generator (which the gate now holds), and refuses the change unless the checked-in file matches. It no longer trusts a test the pull request could change. The SDK's config types are read like any other code, so the SDK's policy lists the default block-list addresses they name.

## 3.0.0

### Major Changes

- 52e71af: Private windows are a private browser profile's: its extension switches say what runs there. The config's `extensions.settings.<id>.private` is gone, and a config that sets it is refused; so are the SDK's `inPrivate` on installed extensions and in `configureExtension()`, and the Settings app's and tray's "Allow in private windows". The tray now shows the extensions of the last focused page's browser profile ("Extensions in Work"): its icons are those switched on there, and its switches switch them in that profile, locked where the config sets them.
- 5c11ddc: `domicile list-bindings` prints the running shell's keys and gestures in each
  binding mode and what they run. A shell command can now answer, and
  `domicile send-shell` prints the answer: Manganese's `get-workspaces` and
  `get-tree` answer with JSON, as `swaymsg -t get_workspaces` and `get_tree` do.
  
  Breaking: `onCommand` may return `Ok({ output })`;
  `shell.commands(help, bindings)` takes the bindings, which `bindKeys`
  describes for you; and `shell.answer(sent, ran)` takes the command's `Result`.
- 756c1bd: `domicile list-shell-commands` (also `send-shell --help`) prints the commands
  `send-shell` takes, as the running shell describes them. `send-shell` now fails
  with the shell's reason when the shell refuses a command or never says it ran
  it, instead of always succeeding.
  
  Breaking: `bindKeys` takes `commands`, describing what `onCommand` runs, and
  `onCommand` returns `Ok("ran")` or `Err(reason)`. `shell.commands(help)`
  replaces listening without a description, and `shell.answer(sent, refused)`
  reports how each command ended. Manganese describes all of its commands.

### Minor Changes

- 7680c50: Extensions work in every browser profile. An extension the user installs from the Web Store or loads unpacked in one profile is installed in every other, starting on (off in a private profile) and switchable in each, and one they uninstall leaves them all. The tray shows the actions of the focused page's profile's extensions and opens their popups in that profile, so an extension switched on only in another profile, such as 1Password in a work profile, has its icon, popup and sign-in there. The SDK adds `extensions.setProfile`, and each action and popup request carries its `profile`.
- 9478a19: Each browser profile in the config is a Chrome profile of its own, with its own sign-ins, site data and extensions; a private profile keeps nothing past its last page. Shells get `domicile.browserProfiles`, each browser window's `profile`, `openBrowserWindow(url, partition, profile)` and `<webview profile>`. Private pages now open in the default private profile. Extensions stay out of it unless its `extensions` names them, rather than through `extensions.settings.<id>.private`.
- 87ac040: The compositor serves `xdg-system-bell-v1`, so a terminal's bell reaches the shell. `domicile.windows.bells()` streams each ring with the `appId` of the window that rang.
- 394ecc7: Electron apps can pop up menus (`Menu.popup`), as Claude's menu button does: the shell draws the app's menu where the button was pressed, with the same look as the app's menu bar, and the entry chosen runs in the app. Shells read a window's popup menu from `popupMenu` (`appPopupMenu` in `@domicile-desktop/sdk/app-menu`) and answer it with `domicile.browser.answerPopupMenu`.
- 8f74f44: Manganese shows an Electron app's message box over the window that asked, with the app's buttons in its order. Enter presses the app's default button and Escape its cancel button, and the app's checkbox, such as "Don't ask again", is a switch. `@domicile-desktop/sdk/message-box` reads a window's `messageBox` for any shell.
- d3978bb: Electron apps' views show in their windows. The SDK lists them in `domicile.browser.views`, apart from `domicile.browser.windows`, so window lists, task switchers and tiling never treat a view as a window. Manganese draws each view over its window's page where its app asks, hides it while the app hides it, treats a click in it as a click in the window, and runs the app's menu keys pressed in it.
- 2794947: Electron apps can make their windows fullscreen (`setFullScreen`), and they read and hear what the shell makes them (`isMaximized`, `isFullScreen`, `maximize`, `enter-full-screen` and the rest) instead of a window that always reads as normal. Shells read what an app asks from a window's `wantsMaximized`, `wantsMinimized` and `wantsFullscreen`, and report what they made it with `domicile.browser.setWindowState`.
- 0e71fa1: Games and VM viewers can confine the pointer to their window, or the part of it they name, and read raw mouse motion. On a console the engine holds its cursor inside the boxes the shell passes to the new `DomicileHost.confinePointer` (`pointer.confine` in the SDK), across monitors too; `DomicileWindow.pointerRegion` is the client's region. Relative motion now carries the mouse's unaccelerated deltas from libinput as `dx_unaccel`/`dy_unaccel`, so aiming no longer follows pointer acceleration, and a shell's warp still sends no motion. Manganese confines the pointer for the focused window that asks, and follows it as it moves.
- f5fbd04: The desk config's `electron.apps` lists desktop file ids of installed Electron apps to run on the desktop's engine. The compositor writes a copy of each entry that runs it with `domicile open --electron`, first on the desk's data directories, so the launcher, links such as `slack://` and notification presses all start it on the engine, whatever the shell.
- 4acd3cd: `domicile open --profile <id> <url>` opens a link in that browser profile, and a link opened without one goes to its site's profile instead of always the default one. The SDK's `browser` gains `profiles`, a `profilesChange` event, `profileFor(url)`, `reopen(id, profile)` and a `profile` option on `open`.
- d0fbc5b: Turn your monitors off on demand with `domicile sleep-displays`, and back on with any key, click or pointer move, or `domicile wake-displays`. Your windows and workspaces stay where they were. Shells get the same through `displays.sleep()` and `displays.wake()`.
- 03dcccf: Holding Super for a moment and letting it go no longer opens the overview: only a quick tap, up to 300 ms, does. Shells can set another limit with `keyboard.grab("Meta", { longestTap })`.
- 996cc29: A shell can hear when nobody has been at the desk for a time it chooses (`session.idleAfter`), or a time before the screens blank (`session.idleBeforeBlanking`). These replace `session.idleWarnings` and the `idle.warn_before_seconds` setting, which are gone.
- 5ef4689: Typing in a window ends a group selection (Meta+A) around it. `<app>` and `<webview>` fire `domicile-key-delivered`, which names no key, for each key press their window gets.
- 3e37020: A client asking to be minimized now reaches the shell as `WindowRequest.Minimize`. The shell can also set `WindowState.Resizing` on a window while it resizes it, and the client sees `resizing` in its configure.
- 2a1913f: A display profile can set a monitor's mode and refresh rate. `mode: [W, H]` now lights the monitor at that size, refusing the profile when the monitor does not offer it, and the new `refresh` (in Hz) picks the nearest rate the monitor offers. The SDK's `Display` gains `refreshMhz`, the rate the monitor scans out at.
- cd75f9a: Picture-in-picture video works: a video's picture-in-picture button, or a site's, floats the video over your windows in the corner of its screen. Drag it to move it, drag an edge to resize it, and point at it for play, pause, track, back-to-tab and close controls. Shells list the videos in `domicile.pictureInPicture` and show one with `<app picture-in-picture="id">`.
- c454256: A display profile can drive a monitor in HDR (HDR10) with `hdr: true`, and set how bright ordinary content's white is there with `sdr_white` (203 cd/m² by default). It is off by default and used only where the monitor's EDID takes PQ and its connector scans out in 10 bits. The SDK's config types gain both fields, and Settings reads profiles that set them instead of refusing them.
- 09a3ad4: The profile menu switches the page's profile's extensions on and off. Every profile now has every extension the config names, switched on or off in it, so one switched off keeps its data. A profile whose config names its `extensions` has those switches locked to the config; any other starts each extension on (off in a private profile) and leaves it to the user. Shells get `browser.setExtensionEnabled(profile, id, enabled)` and each profile's `extensions`, `enabledExtensions` and `lockedExtensions`.
- 3bdac3b: `KeyAction.Hold(press, release)` runs one action when a chord is pressed and another when it is let go, such as showing an overlay only while a key is held. The release runs even if the binding mode changed meanwhile.
- f268f2d: A shell can open a scheme's links itself: `domicile.shell.links(["mailto"])` claims them, and `domicile open` (so `xdg-open` and apps' links) and the Email portal hand them to the shell instead of an app.
- fb07c3f: The config takes a `browser` section: browser profiles, the default and default private profile, and the profile each site opens in. Nothing acts on it yet.
- 24b88fb: Dragging the title bar or edge an app draws itself, such as a GNOME app's header bar or Firefox's tab strip, moves or resizes its window. The compositor checks the press is still held, takes it from the app, and reports `WindowRequest.Move` or `WindowRequest.Resize` (with a `ResizeEdge`); Manganese runs the drag as it does a Meta drag.
- 81215c5: A shell can name any window to a capture tool. Each window's `toplevelId` and each browser window's `toplevelId` is its identifier on `ext-foreign-toplevel-list-v1`, so a shell can hand it to a tool such as `grim -T` instead of matching by title. The compositor sends a native window's on `app_appeared` and the browser windows' on `browser_toplevel_ids`.
- d566f68: A cursor an app draws itself, such as a game's, an image editor's brush or a VM viewer's, now shows in place of the arrow. The compositor sends each image the app commits as a PNG on `app_cursor`, and `DomicileWindow.cursorImage` gives it to the shell as a CSS `cursor` value. Manganese sets it on the window's element.
- 86c57d9: An agent let reach the entire desktop can be remembered, and comes in without asking from then on. A running agent's reach can be changed from the bar, and Settings › Agents lists every agent connected or remembered, to stop or forget. `domicile list-agents`, `stop-agent` and `forget-agent` do the same. The SDK adds `PortalAnswer.Agent(reach, remember)`, `PortalAnswer.Change()`, the dialog's `current` and `remembered`, `portals.changeAgent`, `portals.agents` and `portals.forgetAgent`; `AgentDialog` draws the Remember switch and the change dialog, and the capturing indicator and Manganese's bar a Change button.
- 51a769e: `browser.clickMatch(id, selector)` and `<webview>.clickMatch(selector)` click the first shown element in a page matching a CSS selector, as a press of the mouse's main button does, and resolve whether one matched.
- 5a70826: A video entering picture-in-picture grows out of its page again, the close button shrinks it back too, and neither way flashes. `<app picture-in-picture>` fires `PICTURE_IN_PICTURE_SHOWN_EVENT` once it draws the video.
- 8c477cc: Name a monitor to turn only that one off, like `domicile sleep-displays DP-1`. It keeps its windows and workspace, and stays off while you use the others until `domicile wake-displays DP-1`. Shells pass the name to `displays.sleep()` and `displays.wake()`.
- 382819f: Manganese draws an Electron app's menu bar under its window's tab. The app's accelerators run their entries, Alt and a menu's letter open it, and Alt shows or hides a bar the app auto-hides. The SDK reads a window's menu with `@domicile-desktop/sdk/app-menu` (`appMenu`, `acceleratedBy`, `openedByMnemonic`), and the component library has a `MenuBar`.
- befeb71: Gmail and Messages inboxes, the Gmail bar module and launcher bookmarks take a `profile`, the browser profile they open in, so two Gmail accounts can live in two profiles. A site's app window is now in a browser profile, its site's by default, and `domicile open --app --profile <id>`, `browser.openApp(url, { profile })` and `browser.fetch(url, { profile })` pick one.
- 4a4f057: Electron apps on the engine behave more like their own Electron:
  
  - Closing a window asks the app first, so an app that closes to its tray, as Slack and Element do, keeps running there instead of quitting.
  - `win.hide()`, `win.show()` and `show: false` hide and show a window, its page still running. The engine lists a hidden window with `isHidden`, and Manganese keeps it off every workspace until its app shows it.
  - A window's own title (`setTitle`, or `page-title-updated` prevented) is the one the desktop shows, so Claude Desktop reads "Claude", not "index.html".
  - `ipcRenderer` is an EventEmitter, so `ipcRenderer.emit` reaches the preload's own listeners. Element's preload calls it as it starts, and showed "Unable to load config file" without it.
  - Manganese draws an app window with its app's icon, in its title bar and in the screenshot and screen cast pickers, instead of its page's.
  - A window has the properties Electron gives for what its methods set: `autoHideMenuBar`, `menuBarVisible`, `fullScreen`, `resizable` and the rest, and its page `audioMuted`, `backgroundThrottling` and `userAgent`. Element reads `autoHideMenuBar` once its page loads.
- ebfad4b: A site's "Sign in with" account chooser (Sign in with Google and other account providers) now works, drawn by the shell: over the page after you press the site's button, or in the page's corner when the site offers it on load. Shells get it as the `domicile-identity` event on a browser window's element.
- 69247ca: The tray has a menu of every icon at its end. Pin or unpin any app or extension icon, switch extensions on and off, and change what each can do: its options, which websites it can read, private windows, local files and user scripts, or uninstall it. Settings your config sets show locked. Shells get the same through `domicile.extensions.installed`, `setEnabled`, `configure` and `uninstall`. `Menu` holds check, radio and submenu items, and `ListRow` takes `actions` beside a pressed row.
- 94e5909: Settings reads every key the compositor reads, such as `input.mouse`, `input.touchpad` and `terminal`, instead of refusing the config. Its schema is now `@domicile-desktop/sdk/config-schema`, a Zod schema generated from the compositor's config with its defaults filled in.
- bc8db8f: Remove a copy from the clipboard history: `clipboard.remove(id)` in the SDK, and a Remove button and the Delete key in manganese's clipboard panel. Each entry says whether it is `current`; removing the current one empties the clipboard.
- e821d1f: A display profile can turn on adaptive sync (variable refresh rate, FreeSync, G-Sync Compatible) per monitor with `adaptive_sync: true`. It is off by default, asked for only where the monitor and driver report support, and retried without it when the driver refuses the modeset. The SDK's `Display` gains `adaptiveSync` (`unsupported`, `off` or `on`), which says what the hardware is doing. Settings now reads profiles that set `refresh` or `adaptive_sync` instead of refusing them.
- 46d7737: Settings › Agents › Connect from the web turns on `agents.web`, which has the desktop run `domicile mcp --relay` so agents on the web, such as claude.ai, can reach it. Settings shows the desktop's address to copy into the agent, whether it is ready, and each agent signed in, with Sign out.
- 8ff882e: Extensions can run in private windows. Each extension's chrome://extensions settings are now yours to set: whether it runs in private windows and on local files, whether it may run user scripts, and which sites it runs on (when you click it, on specific sites, or on all sites). Set them in the config's `extensions.settings`, by extension id, or in the Settings app, which shows the ones an extension can use while it is on and moves Options and Uninstall to the bottom of its row. A setting the config drops goes back to Chrome's default.
- 0a4d218: The SDK's `Display` gains `hdr` (`unsupported`, `off` or `on`), `peakLuminance` (the panel's peak in cd/m², zero when its EDID reports none) and `sdrWhite` (the white SDR content is shown at while HDR is on), so a shell can offer HDR only on the monitors that take it.
- 9c805c4: Back and Forward list the pages that way on a long press or right click, as in Chrome. `<webview>` gains `history()`, `goToHistoryEntry()` and `goToHistoryEntryInNewWindow()` for shells' own menus.
- 9bd54ab: The config can name a terminal with `terminal`, such as `["kitty"]`. When it does, applications that run in a terminal, such as htop and vim, show up in the launcher and under "Open with", and `domicile open` runs them in it. Meta+Return opens it in Manganese. Without one, nothing changes: Domicile still has no default terminal.
- a2cab16: `domicile exec <program> [<arg>...]` and the SDK's `KeyAction.Exec` start a program for any shell, found on the desktop's `PATH`, and say why when it does not start; a key's failed start is a notification. Manganese's `exec` command is gone: its `exec()` builds `KeyAction.Exec`. `domicile drag` replaces `pointer press`/`release`, which let go as each command ended, and `domicile type` presses Return for a line break. The MCP server gains an `exec` tool, and its `drag` holds the button.
- d6373e3: A shell's console messages keep their severity in the desktop's logs, so its errors show by default and `console.debug` shows at `domicile set-log-level debug shell`. `logger(subsystem)` from `@domicile-desktop/sdk/logger` names the part of the shell that said each line, filed as `DOMICILE_SUBSYSTEM` in the journal.
- 09be8b7: Text fields in pages, web apps and Electron apps check spelling, in American English unless the config's `spellcheck.languages` says otherwise. The dictionaries ship with the engine and are never downloaded. A context menu event over a misspelled word carries `misspelledWord`, `spellingSuggestions` and `replaceMisspelling()`, and runs `add-to-dictionary`; manganese puts the suggestions at the top of the field's menu.
- da632d6: A shell can give you a way back from a VM or remote desktop viewer that holds your shortcuts. A chord bound `--inhibited Meta+Escape` stays the shell's while that window has the keyboard, and `keyboard.switchShortcutsInhibitor` turns the window's hold off and on. Manganese has a `shortcuts-inhibitor toggle` command to bind to it.
- 85ad296: Electron apps' menu bars reach the shell. The Electron socket sets a window's menu with `set_menu_bar`, and a browser window list includes it as `menu` (the entries as JSON), with `menuBarVisible` and `menuBarAutoHide`. A shell clicks an entry with `clickBrowserWindowMenu`, and the app hears `menu_clicked` with the entry's id. A `<webview>` also fires `domicile-guest-keyup` for a modifier let go of in its page, so a shell can tell an Alt tap from Alt held for a chord.
- e4f3394: Right-click a video for "Picture in picture", and drag a picture-in-picture video's progress bar to move through it. Shells get the menu's `picture-in-picture` action with `canPictureInPicture` / `inPictureInPicture`, and `pictureInPicture.seek(id, seconds)`.
- e7b707c: The profile menu pins a site to a browser profile, so it opens there from now on. The engine keeps the pins across restarts, under the config's own `browser.sites`: a site the config names shows locked. Shells get `browser.pin(site, profile)`, `browser.siteFor(url)` and each profile's `pinnedSites` and `configSites`.
- 8a2777f: Electron apps' views (`WebContentsView`) reach the shell. The Electron socket opens a view with `open_window` and `"view": true`, and places a window's views with `set_views`. Each page's size goes back to the app as `resized`. A browser window list includes each view right after the window that holds it, with `parent`, `x`, `y`, `width`, `height` and `isHidden`, so the shell can draw it where its app asks or lay it out its own way.
- 133ce8a: Browser profiles have an order. The config's `browser.order` lists profile ids, and the profiles it leaves out follow by id. The compositor sends the profiles in that order, so the profile menu and Settings list them that way.
  
  Settings' Profiles page moves a profile up or down. After its swatches, a color well takes any color, and the swatches now include the theme's cyan.
  
  In the profile menu, middle-clicking a profile opens the page in a new window of that profile, using `ListRow`'s new `onMiddlePress`. The profile button writes its name in black on light colors, where white would be hard to read.
- b95da52: An agent asks before it drives the desktop. `domicile mcp`'s first tool call runs `domicile agent`, which puts an `agent` dialog to the shell: the entire desktop, or only the windows the user checks. Every tool call after is checked against the answer, and the agent is listed as an `agent` capturing session, with what it did last, until it disconnects or the user stops it. The SDK parses them as `PortalKind.Agent`, `PortalAnswer.Agent` and `CapturingKind.Agent`; `<PortalDialogs />` draws the dialog and takes `omitAgents`; Manganese's bar shows each agent as a violet pill with a Stop button.
- 9478a19: Pages open in the profile of their site: the most specific of the config's `browser.sites`, or the default profile. A link, the address bar or back and forward to a site of another profile moves the window's page there in place, keeping its window and its history. Shells get `reopenBrowserWindow(id, profile)` to move a page by hand and `browserProfileFor(url)` to ask where a site goes.
- a85afe8: Electron apps' message boxes reach the shell. The Electron socket asks a box over a window with `show_message_box`, and a browser window list includes the box it shows as `messageBox` (JSON), one at a time. A shell answers with `answerBrowserWindowMessageBox` (`browser.answerMessageBox` in the SDK), and the app hears `message_box_answered` with the button and the checkbox. A window that closes answers its boxes with their cancel buttons.
- 25522ef: Set how held keys repeat with `input.keyboard.repeat` (`delay_ms`, `rate`; 0 turns repeat off). Native windows and pages follow it, and a reload applies it without resending the keymap. The default is 500 ms and 25 a second.
- 19cc2c5: Tapping Super on its own opens and closes the overview, as it does on GNOME and KDE. Holding Super for a shortcut, a drag or a scroll still works as before. Shells can bind a tap of any modifier alone by writing just its name, such as `Meta` or `Alt`, in their keybindings.
- a5ade39: Games and VM viewers can lock the pointer (`zwp_pointer_constraints_v1`). The compositor offers the lock to the shell for the window under the pointer as `pointerConstraint`, and tells the client only once the shell holds a pointer lock on the window's `<app>` and reports it with `windows.pointerConstrained()`. The engine grants a shell's pointer lock with no click first and no browser bubble. Manganese locks for the focused window and lets go when the keyboard moves away. Confining the pointer to a window is offered but not taken yet.
- 5315b06: A video entering picture-in-picture grows out of its place in the page, and "Back to tab" shrinks it back in. Shells read where it was from the video's `source`.
- 6e41263: A browser window lists what its Electron app asks of its looks and input: `urgent`, `ignoresPointer` and `shape`. `FakeDomicileHost.setLooks` sets them.

### Patch Changes

- d2a68f5: `domicile sleep-displays <name>`, `wake-displays <name>` and a shell's per-display white point find a monitor by any name a profile matches: its connector (`eDP-1`), its panel (`BOE NE135A1M-NY1`) or its output name (`drm-<id>`). Before, a monitor with an EDID name answered only to `drm-<id>`. A name that matches no display, or several, fails listing every display's names. Profiles also match a monitor by its connector.
- 057faa5: The night light fades in and out instead of snapping, on every monitor including DisplayLink docks. `setColorTemperature` fades from the color drawn.
- 5a896a8: Print takes a screenshot while the launcher is open. A shell screenshot asked for while the shell's screenshot dialog is up answers as that dialog does, instead of showing a second dialog once it closes.
- 539ce11: An agent that signs in, such as claude.ai, no longer asks for a code: its page waits while the desktop asks "Let Claude sign in to your desktop?", and **Allow** signs it in.
- dec9fc2: A page's `mailto:` link reaches the shell that claims `mailto:`, such as manganese's inbox picker. Chromium opens these links with `xdg-email`, and a desktop's `xdg-email` is `domicile-xdg-email`, which runs `domicile open` on the link its arguments make.
- 6aad1fa: CSS `zoom` on an `<app>` zooms a native window's content and keeps it sharp: the client draws at its display's scale times the zoom, at a logical size that much smaller, so its buffer still fills the box. Popups share their window's zoom.

## 2.2.0

### Minor Changes

- c664ef4: Shells bind touchscreen swipes in from a screen's edge, written `edge:left`, `edge:right`, `edge:top`, `edge:bottom` or `edge`, beside their keys and touchpad gestures. A finger landing at an edge the shell binds waits until it is clearly coming in; a scroll or tap there still reaches the app underneath. Manganese swipes between a monitor's workspaces from its side edges.
- 1af639c: File access, client certificate, Bluetooth pairing and extension permission prompts now ask in the shell, over the page, instead of in Chrome's unstyled dialogs drawn over the desktop. Sites in browser windows can now be allowed to edit files they open. `<webview>` fires `domicile-prompt`.
- eba7d0d: Night-light apps such as gammastep and wl-gammarelay-rs work: Domicile speaks `wlr-gamma-control`, so each can warm, dim or curve each monitor on its own. While an app holds a monitor, the shell's night light leaves it alone, and takes it back when the app lets go. `displays.setColorTemperature(kelvin, display)` warms one monitor by name.
- af7415e: Hide the pointer while typing and after a pause in pointer input, with `theme.cursor_hide_when_typing` and `theme.cursor_hide_after_ms`. The next pointer move, click, scroll or touchpad gesture shows it again.
- bb1e4cb: A page's tooltips, the "send the form again?" question on reload and the "page isn't responding" question are now the shell's, instead of Chrome's. `<webview>` reports its tooltip as `tooltip` with `domicile-tooltip-change`, and `domicile-prompt` gains the `resend-form` and `unresponsive` kinds. Reloading a page a form posted to used to do nothing; it now asks.
- 8eaae53: Configure touchpad tapping, clicking, scrolling and typing suppression, and mouse acceleration and scrolling, through the desktop config. Choose native libinput typing suppression or configurable pauses. Apply settings on reload and device reconnection.
- f592184: Shells bind touchpad gestures of three fingers or more beside their keys, in sway's `bindgesture` grammar such as `swipe:3:left`, and in the same modes. `DomicileHost.grabGesture()` and the `gesture` event carry every phase; `domicile.gestures` wraps them. Manganese swipes four fingers between a monitor's workspaces, and gains `workspace next_on_output` and `prev_on_output`.
- 18413ff: A link for an app, such as Zoom or Slack, asks "Open Zoom?" over its page in the shell's style, naming the app and showing its icon, instead of Chrome's unstyled "Open xdg-open?" dialog. A secure site can be let open these links without asking. Shells get `domicile-external-app` on `<webview>`.
- 69fe0d8: A page that can't load, has a certificate problem, is flagged as unsafe or crashes now shows a shell page with Try again, Go back or Continue anyway, instead of Chrome's own error and warning pages. `<webview>` reports why as `pageFailure` with `domicile-page-failure-change`, and `proceedPastWarning()` passes a warning.
- a354497: A site or proxy that asks for a username and password now asks in the shell, over the page, instead of in Chrome's unstyled dialog drawn over the desktop. `<webview>` fires `domicile-sign-in`.
- 9246b97: A page's color, date and time pickers and a text box's suggestion list are now drawn by the shell, hung from the control, instead of by Chrome. `<webview>` fires `domicile-picker` with the control's kind, value, suggestions and box, answered with `choose()` or `cancel()`.

### Patch Changes

- d69b2f4: A page's notification names its browser window, so only the Gmail inbox's own window has its duplicate notifications cleared; Gmail in another window notifies again.
- cdb3534: Stop touchpad flicks in native apps from scrolling far past where you aimed. Native apps get libinput's scroll distance and run their own momentum; scroll acceleration now applies to pages only.

## 2.1.0

### Minor Changes

- fdad979: Middle-clicking Back or Forward in a browser window's address bar opens that step in a new window, as Chrome does in a new tab. The new window keeps the page's history, and the window you clicked in stays where it was.
  
  `<webview>` gains `goBackInNewWindow()` and `goForwardInNewWindow()`.

## 2.0.0

### Major Changes

- 9fe15f8: Downloads from every window, browser and app alike, now show in one Downloads item on the bar, shown while there are any. It says how far the downloads in progress have come, and its panel lists each download with where it came from, to cancel, open, show in its folder, or remove. The address bar's downloads chip and the downloads popup over the page are gone.
  
  The engine keeps one list of the desk's downloads, so a download outlives its window. The SDK reads it as `domicile.downloads` (`list`, `cancel`, `remove`, `clear`, and a `change` event); `<webview>`'s per-page download properties, `clearCompletedDownloads`, `removeCompletedDownload` and `downloadschange` are removed.

### Minor Changes

- fe90bca: App windows can belong to an app id, and a launch can reuse that app's open window instead of opening another: `domicile open --app --id <id> --reuse focus|navigate <url>`, or `browser.openApp(url, { id, reuse })`. Windows list their `appId`. `browser.countMatches(id, selector)` counts elements in a browser window's page, hidden or not.
- 3980a9a: A `Cast` bar item lists the TVs nearby: extend the desktop onto one, or cast what the share picker picks to it. `@domicile-desktop/sdk/cast` runs the casts, and `<PortalDialogs />` answers a cast's own ScreenCast request. No backend finds TVs yet, so the item stays hidden.
- 66d220b: Show a browser window's zoom and finished downloads in popups that hang from the address bar, as Chrome does. The downloads popup lists each file with Open, Show in folder and Remove from list, and the Downloaded indicator opens it again. `<webview>` gains `downloadCompletedPaths` and `removeCompletedDownload()`; `Popover` gains `anchor` and `quiet`; `ListRow` gains `endOnHover`.
- d3a65c5: Clipboard history rows say whether a copy is an image: `DomicileClipboardEntry.image` is true for an image with no text, and manganese's clipboard history draws those rows with an image glyph.
- eca2588: Clipboard history rows show a thumbnail of a copied image: `DomicileClipboardEntry.thumbnail` is a small PNG `data:` URL (empty for none; the SDK gives `undefined`), and `RowTile` takes a `picture` to draw in place of its glyph.
- 40f5af3: The engine casts the desktop to Google Cast TVs: `domicile.googleCast` lists them, and casts to them and stops. `engineCast(domicile.googleCast)` in `@domicile-desktop/sdk/cast` is its backend, and the `Cast` bar item uses it, so it shows when a TV is near.
- ab2d2f0: The engine hands `Shell` the typed `Domicile` and an app's `main` the `AppDomicile`, built by the SDK's layer, which the engine bundles. Shells and apps no longer call `desktop()`/`appDesktop()`. The SDK drops `system()`, the portal watch helpers and `./appearance` from its public API; use the `Domicile` namespaces.
- ecd3fba: An extension's `action.openPopup()` opens its popup in the tray, so Phantom's tray button opens Phantom. The SDK reports the request as `extensions.on("popup")`.
- 0e8c788: Extension popups size themselves as in Chrome: Blink's auto-resize, between 25x25 and 800x600. Phantom no longer grows wider on every layout, and Solflare gets its full 402x600. The tray shows a popup once its page has loaded, so it no longer opens narrow and then jumps. `contentWidth` and `contentHeight` report only for an `extensionpopup` view. `Popover` takes `withheld`, to lay a panel out before showing it.
- 56e1c22: File picker polish:
  
  - New folder button, and a Hidden files toggle (Ctrl+H).
  - The listing updates when the folder changes.
  - The save name box no longer walks a `/`.
  - No key help in the sidebar; full-size sidebar buttons.
  - Portal labels drop GTK's `_` access key marks ("_Save" shows as "Save").
  - `System.createDir` (`create_dir`) makes a directory. `FileRequest.list` is replaced by `FileRequest.folders` (`systemFolders` in `@domicile-desktop/component-library/folders`).
- e42226f: `theme.force_dark` names sites, such as `mail.google.com`, that the browser draws dark with Chromium's automatic dark mode while the theme is dark, for sites with no dark theme of their own.
- 35b8470: The Google Messages item counts unread conversations read from the page, including ones that were unread before the desktop started, rather than counting its notifications. `<webview>` gains `countMatches(selector)`, which counts the elements in its page that match a CSS selector.
- 6730912: A browser window hidden behind a tab can be screenshotted, previewed and shared: the engine lists it as `isCaptured` while a capture runs, and manganese keeps it laid out under the shown tab. The screenshot and share pickers keep their size when a pick shows a preview. A shared screen's cursor reaches consumers that read it as metadata, such as Chrome.
- a999398: The keep awake panel draws each app's own icon. `idleHolds` now hears app ids, for the shell to name and draw with `useApps`, instead of names.
- 9d4a876: The keep awake pill names the website a browser window keeps the screens on for ("Kept awake by youtube.com"), with its icon, instead of the engine. `<webview>` gains `wakeLock` and `domicile-wake-lock-change`, and the compositor lists the engine's own hold as `domicile-browser`.
- 44d0983: Switch keyboard layouts at runtime. `input.keyboard.keymaps` lists named keymaps; the first is the one the desktop starts on. The `keymap next` and `keymap <name>` commands switch every keyboard and show a toast, and the new `Keymap` bar item, in the default bar left of the theme toggle and on the lock screen, shows and switches it. The item's list and the toast show xkb's name for each layout. A switch lasts until the desktop restarts. The shell option `keymap.hideDefault` hides the item on the first keymap, and the Settings app's Keyboard page edits the list.
  
  The component library adds `ChoiceRow` (`RadioRow`, `CheckboxRow` and `ChoiceList`), the screenshot picker's rows as a component, and `ChoiceToast` takes a `detail` line.
- 57b5b1f: A watch's and a D-Bus match's `items` are `Listened<T>`: `Listened.Heard(item)`, or `Listened.Missed()` after a compositor restart, when changes in between were not heard. The battery, Bluetooth, network, tray menu and icon theme readers read again then.
- b2c6fd5: Cast the desktop to Miracast TVs (Fire TV, Roku, Samsung, LG, Windows wireless displays) over Wi-Fi Direct or the LAN. The new `domicile-miracast` service runs each cast; `miracastCast(domicile)` in `@domicile-desktop/sdk/miracast` is its backend, and the `Cast` bar item lists its TVs.
- 93f015d: A page can ask for window management, local fonts, idle detection and automatic downloads. The shell asks the user, and Settings and the site panel show each.
- b85d9bb: Name what keeps the screens on. A new `idle_holds` system call (`session.idleHolds()` in the SDK) lists the windows and applications holding idle inhibitors, and the bar's eye opens and names them. The compositor logs each change, and the input that restarts the idle clock when it was getting close to blanking or locking, naming the event and device for the browser's own input.
- fccc784: Automatic brightness and a night light, as on macOS. The backlight follows the room's light from iio-sensor-proxy and learns from the levels the user sets. The night light warms every monitor from sunset to sunrise in the time zone's city, or on custom hours, with a switch in the brightness popover. Both are on by default and set in the Settings app's Shell page or under `shell_options`. Shells set the color temperature with `domicile.displays.setColorTemperature(kelvin)`.
- bbf849b: A client can ask to be laid out at a named place in the shell's page (`domicile_anchor_v1`). Shells read it as `DomicileWindow.anchor`.
- 3bb9bd5: A download's file picker starts in the download folder (`XDG_DOWNLOAD_DIR`). The file chooser event has `currentFolder`.
- c15ba93: Shells and manganese packages take the typed `Domicile` instead of the raw host. `PortalDialogs` takes `domicile` (no more `host`/`desktopOf`), `usePortalWallpaper` and manganese-host's helpers take `Domicile` slices, and the SDK's `bindKeys`, `fireGlobalShortcuts`, `watchShellOptions` and `casting` take namespaces. Adds `portals.fireShortcut`.
- 2fe5852: Everything that took `system(domicile)` takes `desktop(domicile)`, or the namespace it calls.
  
  - SDK: `keyboard.keymaps` and `keyboard.selectKeymap`. `watchMenu`, `readIconTheme`, `watchIconTheme` and `previewFile` take `{ dbus }` or `{ files }`. `MenuSystem`, `IconThemeSystem` and `PreviewSystem` are `MenuDesktop`, `IconThemeDesktop` and `PreviewDesktop`.
  - system-apps: functions take `AppsDesktop` (`./apps-desktop`). `./fake-system`'s `fakeSystem` is `./fake-desktop`'s `fakeDesktop`.
  - component-library: `AppChooser`'s `system` prop is `domicile`; `PortalDialogs`' `systemOf` is `desktopOf`, and its `host` is a whole `DomicileHost`; `systemFolders` is `desktopFolders`, over `domicile.files`; `usePictureUrl` and `useApps` take `domicile.files` and `AppsDesktop`.
- 52a1d65: The screenshot and screen share pickers draw a window that is not on screen, such as a tab behind another, in place of the desk when it is picked. `System.previewWindow` draws one, through the compositor's new `preview_window` system call.
- 3e5b976: The print dialog labels every option and saves to PDF: pick "Save to PDF" as the destination, then where to save it.
- 2430e48: Screen recording: `domicile screen-record` and the Screen Record launcher entry pick a screen, window or region and record it with its sound to `~/Videos/Screen recordings/`, with a floating toolbar (pause, resume, stop, discard) left out of the recording.
- 9fd298a: The screen share picker offers browser windows, streaming the page alone, and previews each source on the desk. The screenshot picker shows the same preview tiles.
- 20a1fc5: `desktop(domicile)` (`@domicile-desktop/sdk/desktop/desktop`) builds the desktop as one typed object, a namespace per subject: `windows`, `browser`, `displays`, `keyboard`, `pointer`, `theme`, `appearance`, `session`, `clipboard`, `tray`, `notifications`, `extensions`, `portals`, `files`, `processes`, `dbus`, `capture` and `shell`. Values are `undefined` rather than `null`, and each namespace's events come through `on`, which returns its unsubscribe. `appDesktop(host)` does the same for an app module.
- ee63a45: The top bar's sharing indicator says what is shared. It is a red "Sharing screen" pill, and its panel lists each source by name with what of it is shared: a window with its application, a screen by make and model, all screens, or part of a screen with its size. A region covering one whole screen is listed as that screen, and one covering every screen as all of them, instead of "Region". `Captured` carries a window's app id, a monitor's description, the monitor a region is on, and a new `Desk` kind.
- d9f5353: `stat` reports `realPath`, the path with every link resolved, so two paths to one file compare equal. The file dialog uses it to list a user folder once when a link leads a second one to it.
- 6c3db42: A virtual monitor can be resized in place with `resize`, keeping its output, windows and casts.
- 9c89f16: A virtual monitor can have a scale of its own, such as 1.5, when added or resized (`addVirtualMonitor` and `resize` take `scale`).
- ca86667: A shell can add a monitor with no connector, which the desk extends onto and only a capture shows, with `system(domicile).addVirtualMonitor()`. Casting to a TV extends the desk this way.
- 0c58b28: `pointer.warp` takes an `unlessOver` box: the engine leaves the pointer where it is while it is over that box, including over a browser window's page, which the shell cannot see. Manganese passes the newly focused window's frame, so the pointer stays put when it is already on that window.
- ee1cc17: `<webview partition="persist:name">` gives a page storage of its own, kept on disk; any other name keeps it in memory. `openBrowserWindow(url, partition)` opens a window in one, listed with its `partition`. A page's own navigation fires a cancelable `domicile-will-navigate` first.

### Patch Changes

- 22844b3: Docs audit: Wayland-only app support and the apps we check, the config schema served from domicile-desktop.com, locking in a `nix run` trial, portal requests a shell must answer, a complete packaging example, GPU troubleshooting for users, a NixOS flake example, differences from Chrome, and contributor-only sections labeled in the package references.
- 17064a7: A browser window whose `<webview>` moves in the shell's document shows its page again where it lands. Before, the page stayed detached and the window froze, which happened when a window crossed monitors while being resized.
- a88ce23: The engine is a workspace package: its shell tests run in `test:shell`, and its checks against a built tree in `test:engine`.
- 62a671f: An extension's `sidePanel.open()` opens its side panel as a tiled window of its own, with no address bar, so Phantom, which opens in its side panel by default from 26.37, opens again. A popup an extension asks for opens under the icon that was clicked, on that monitor, not on the focused one; the tray state gains `clicked`.
- 98d378e: A page's window opened at a size, such as a Slack huddle, opens floating at that size instead of stretched into a tile.
- 2a87739: The screenshot and screen cast pickers take a part of a window that is not on screen, dragged over its preview.
- 2bf4b18: A desktop whose machine lacks the lock's PAM service, such as a `nix run` trial, does not lock: locked, nothing could unlock it. An urgent notification, "This screen won't lock", says so at startup, and the log names the file to add. Adding it turns the lock on with no restart. The Manganese page notes this under its trial command.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- 75799a0: Dragging a window's edge no longer makes its contents jitter. While an `<app>` or `<webview>` has `resizing`, the window's latest frame shows at its own size in the top left corner until the window draws at the new size, instead of being stretched to the new size and then snapping back.
- b1041f8: The last package-specific scripts leave `scripts/`: `dev-shell` becomes a package the shells' `start:dev` runs, docs media capture moves into the site, `update-engine-release.sh` and the IDL check into the engine, and `smoke-compositor.sh` into the e2e harness.
- 66bfb0d: Shell and app examples, on the site and in the docs, come in React and in plain JavaScript, with a plain JavaScript example shell beside the React one.
- eb6b52a: Dragging a browser window's edge no longer holds the whole desktop to the page's pace. While a `<webview>` has the `resizing` attribute, as an `<app>` already could, the page's latest frame stretches to each new box at once instead of the desktop waiting for the page to draw at it. Manganese sets it on every browser window during a resize.

## 1.0.0

### Major Changes

- 2056529: The first release.
