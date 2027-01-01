# domicile

## 1.4.0

### Minor Changes

- cf03845: A config that sets no keyboard layout types on the one the computer was set up with (`localectl`), on the lock screen too, instead of `us`. Settings › Keyboard shows it.
- b7cf9ed: The Scanner app scans the next page by itself after a delay, scans both sides through a feeder that reads one, turns pages by their text, takes black and white negatives, and scans when the scanner's own button is pressed.
- 37e5470: Settings, under **Privacy**, lists the parts of sites you hid, each with **Show again**.
- e8f1f41: A shell makes temporary changes to the config with `domicile.config` (`setOverride`, `resetOverrides`, `overrides`), over the engine's new `changeConfig` and `configoverrides`. Each change says what the file has under it (`written`). An extension's site and file access are set in every browser profile, and one the user installs starts off in every profile, for the shell to ask where it goes on.
- a2b799c: The banner on a window you took from an agent has a Stop button that ends the agent's session, and no longer has Hide. It's roomier, and its buttons wrap under the text in a narrow window.
- c900786: Agents on the web: the desktop dials the relay over TLS and checks its certificate. `domicile mcp --relay` takes `tcp://<host>:<port>` for a relay in plain TCP.
- 4809bee: Shells see agents' seats: `domicile.seats` lists each agent seat (name, pointer, focused window, held and taken windows) and takes a window from an agent or gives it back, and each window's `heldBy` names the agent seat holding it. `useSeats()` follows the list in React. A window the user takes from an agent stays theirs until given back.
- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 395ac9e: Each agent session's seat has its own clipboard and middle-click selection, so an agent's copy never replaces the user's clipboard or reaches the clipboard history.
- 79d8d48: `idle.ignore_pointer_motion` blanks and locks whether or not the pointer moves: its motion holds off neither timeout and lights no dark screen. Keys, touches, clicks and scrolling still do. For a mouse that reports motion by itself. The engine says whether each input was a key, a touch, pointer motion or another use of the pointer, and reports the rest however much the pointer moves.
- 786360e: Browser windows no `<webview>` shows, or whose `<webview>` is not rendered, have their pages unloaded while the computer is short of memory, much as Chrome unloads tabs, and load again when they are shown. Shells get `isDiscarded` on a window, `browser.discard(id)` to unload one by hand, and `browser.on("memoryShort", …)` to decide themselves which go.
- 3169385: The runtime sandbox passes the host's objects to each sandboxed file through one membrane, and reports a write to a shared host object (a global, a built-in module, what is read from them), an async hook or a diagnostics channel subscription as `eval`.
- 2f57127: Settings › Keyboard lists every shortcut on the desktop: the shell's in every mode with what each does, extensions' commands and the ones apps bind through the GlobalShortcuts portal. Search by words or keys. Keys two things want are flagged on both.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.
- 2a2328a: A shell command that acts on a window takes `--window <id>` after its first word (`domicile send-shell move --window <id> right`) and runs on that window, not the user's focus, and an agent's `send_shell` takes one for a window its seat holds, so an agent can move its own window to another workspace. A shell marks such commands `window: true` in `bindKeys`' `commands`, and `onCommand` gets the window as its second argument.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 9e97085: `files.watchDevices(subsystems)` hears the kernel's device changes (netlink
  uevents, and link changes for `net`). The hardware and network-interface
  watches reread `/sys` only on a change instead of every 5-10 seconds.
  `sdk-react`'s `watchPresence` is replaced by `followDevices`;
  `watchInterfaces` no longer takes an interval.
- a1ce3af: A file chooser an agent's press or key opens waits for the agent (`Domicile.fileChooser`, `Domicile.chooseFiles`), not the shell; the MCP server's `browser_choose_files` answers it.
- 8f7cffb: Extensions can group tabs (`tabs.group`, `tabs.ungroup`, `tabGroups.get`, `query`, `update`, `tabs.query({groupId})`), so Claude in Chrome runs on a desk.
- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
- 962d6ae: The engine acts on the lists' `$redirect`, `$removeparam` and `$csp` rules, blocks a server's redirect to a blocked address, finds a tracker behind a CNAME by its canonical name, as Brave does, and keeps each list as long as its `! Expires:` says. The config's new `browser.block_in_electron_apps` blocks in Electron apps' pages too, in Standard. Carried from #2662 by lillecarl.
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
- 014cd90: A shell can label a page's links and controls for the keyboard, as Vimium
  does. `browser.hintTargets(id)` lists those a press would reach, in the page's
  iframes and shadow trees too, and `browser.pressTarget(id, ref, { newWindow })`
  presses one as the user's own click does.
- ae75ee2: Tab completion for `domicile` in bash, zsh, fish, nushell, elvish and PowerShell, installed by the packages: commands, flags, window ids, displays, agents and the running shell's `send-shell` commands.
- a537f10: History has a sidebar like Settings': a calendar that moves the list to a day,
  and the sites with the most pages, each of which narrows the list to its own.
  
  - "More from this site" picks the site instead of searching for its name.
  - In a narrow window the search is over the list, and a button beside it opens
    the calendar and the sites.
- 54d9f83: The Scanner app makes your scanner's ICC profile from an IT8 color card, under **Advanced**.
- c76af17: The engine takes the tracking out of a link from one site to another: in
  Standard, click ids such as `fbclid`, `gclid` and `msclkid` (Brave's list);
  in Strict, the `utm_` campaign parameters too. Off keeps everything. Each
  profile's new `protections.remove_tracking_from_links`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch.
- 87c2610: A new person's first login opens setup, which asks for the keyboard, the look,
  another browser's history and when to lock, a question at a time.
  `domicile://settings/setup` opens it again. A shell that lists a `tour` command
  gets it sent at the end.
- 8b27261: `domicile open --app <module>#<fragment>` opens an app module's window at that fragment, which the app reads as `location.hash`, and `domicile-settings <page>` opens Settings on that page. The shield's Privacy settings opens Settings on the Privacy page.
- f2f2a39: Hold Meta+M and talk to type into the focused window. Speech becomes text on this computer, with a model downloaded the first time. `dictation()` binds other keys, and `domicile-transcribe` gives any program speech to text.
- 08c0dfe: `@domicile-desktop/system-media` reads the MPRIS media players on the session
  bus, keeps them current, and plays, pauses and skips. A locked desktop still
  runs its reads and those three controls, so a lock screen can show what plays
  and control it, as a phone's does. Seeking and every other MPRIS call stay
  refused while locked.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- 173803e: Hide a part of a site from a browser window: **Hide this…** in the page's menu and **Hide…** in the pick card hide what was picked, everything like it or the section around it, with an Undo, and the shield shows them again. `PageMenuCommand.HideElement` is new; `PageElementPicker` takes `site` and `hideAt`, `PageMenuWindow` takes `hideAt`, `pageMenuFor`'s page takes `canHide`, and `AddressBar` and `SiteShield` take `onShowHidden`.
- 8fa0909: A shell can cast silently: `casting(domicile).start(backend, target, mode, { silent: true })` sends the picture alone, for a room that hears the desk on a speaker of its own. The engine's Google Cast then mirrors the desktop without its sound (`startCasting(id, silent)`), and the ScreenCast portal names no sound node for the picture's stream (`PortalAnswer.ScreenCast`'s third argument). A silent cast's share picker answers silently too. A Miracast backend refuses a silent cast: its service always sends the speakers' monitor.
- 2285afe: A `<webview>`'s `nextMatchCount(selector, count)` and
  `browser.nextMatchCount(id, selector, count)` answer how many elements match
  once that is no longer `count`, heard by a MutationObserver in the page rather
  than read on a timer.
  The Google Messages item and inbox follow their unread count with it instead
  of reading it every 5 seconds, and `Inbox.Window`'s `countUnread` gets
  `nextMatchCount`.
- 630af2d: The engine hides what the filter lists name by a page's elements (`##.ad`,
  `example.com##.promo`), with their exceptions and `$generichide`, in
  Standard and Strict alike: the browser sends each website frame its site's
  rules and the generic ones before it commits, and the renderer asks about the
  page's classes and ids as they appear.
- 0ee2e8f: Pick parts of a browser window's page to copy: **Pick elements…** in the page's menu, Ctrl+Shift+C or `browser pick` outlines and numbers what you click, and copies it with a note as text or as a picture of the page. `BrowserCommand.Pick`, `PageMenuCommand.PickElements` and `PageElementPicker` are new.
- e8f1f41: Extensions are switched on per profile. The Settings app's Extensions page has no switch: it shows the profiles each extension is on in, with **Choose profiles**, shows its settings while it is off, and asks which profiles a folder just loaded goes on in. The tray's menu switches an extension the config lists by a temporary change of the profile's list, until the desktop restarts. The Profiles page does the same on a read-only config, and on one it writes changes the file's list in one click; either way it shows "Changed from your config" with Reset. The SDK drops `extensions.setEnabled`; `browser.setExtensionEnabled` switches through the config where the config sets it, and `browser.changedExtensions` and `browser.resetExtension` show and end those changes.
- a8f0c62: Each agent session has its own pointer and keyboard. `domicile pointer`, `drag`, `scroll`, `key`, `type` and `focus-window` take `--agent <session>`, and `domicile agent` prints its session. The MCP server's pointer and key tools use it, so only `send_shell` waits for the user to step away.
- 34f4903: A shell lists and runs extensions' commands and menu items: `extensions.commands`, `on("commandPressed")` and `runCommand()` for `chrome.commands`, `extensions.menu()` and `runMenuItem()` for the items an extension adds to its action's menu, and `extensionItems` and `runExtensionItem()` on a page's context menu event.
- 198d89b: `@domicile-desktop/playwright` drives a running desktop with Playwright: browser windows as pages, and native apps by role. `domicile accessibility --json` prints a window's elements for a program to read.
- fc566f5: The engine hides cookie banners and blocks the scripts that show them, with the config's new `browser.cookie_banner_lists` (the EasyList Cookie List and uBlock Origin's cookie notices unless set), in each profile whose new `protections.hide_cookie_banners` is on, which it is unless set. A shield turns it on or off for a site or a window as `hideCookieBanners`, and Settings › Privacy has a switch for it.
- c0d8052: A `<webview>` reports how its page blocks ads and trackers and how many of its requests were blocked (`privacySite`, `blockAdsAndTrackers`, `blockAdsAndTrackersSetFor`, `blockedCount`, `domicile-site-privacy-change`), and `setBlockAdsAndTrackers(mode, "site" | "window")` changes it for the page's site, kept in its profile, or for its window until it closes.
- 06fcd97: Every command and MCP tool that acts on a window takes the window's id, and acts on the driver's focus without one: an agent's own focus for an agent. `close-window`, `kill-window`, `accessibility`, `accessibility-act` and `devtools` take it as `--window <id>`, and `close_window` takes `window`. Manganese runs any window command on a named window.
- c18b1a0: An agent seat's pointer and keyboard reach browser windows at desk positions. The compositor sends each step to the browser as `agent_input`, which hit tests the desk point to the page under it, refuses the shell's own page, carries drags between pages, and answers `agent_input_reached`. The user's own press or key in a browser window an agent holds takes it. Manganese draws an agent's ring, name and pointer on browser windows too, and its agent pill lists the browser windows an agent uses.
- 286de9e: Settings › Privacy lists the sites whose protections the shield changed in the chosen profile, with **Turn back on** or **Remove** for each. The engine's command socket lists and sets them with `site_privacy` and `set_site_privacy`.
- f825749: An agent that signs in, such as one on the web, goes by the name it signed in with and its site, such as "Claude (claude.ai)". Remember holds for that sign-in, so one you remembered before asks once more.
- a6bf01c: The Scanner app matches colors by your scanner's ICC profile, under **Advanced**.
- bd6ceb4: The engine hides the device's details from pages, as Brave farbles them: a
  canvas's exported pixels, what an `OfflineAudioContext` renders and
  `navigator.hardwareConcurrency` come out a little off, the same way for one
  site all session and differently for each site and each start. Off reads the
  truth. Each profile's new `protections.hide_device_details`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch, "Hide your
  device's details".
- d529513: `domicile open domicile://settings/<page>` opens Settings on that page, and `domicile open domicile://history` opens History, as `domicile-settings <page>` and `domicile-history` do. A shell page can no longer claim `domicile:` links.
- 1fce39d: DevTools input sent to a browser window's own page, as `domicile devtools <window>` and the MCP server's `browser_` tools send it, leaves the user's focus where it is: a press focuses that page for the agent only, and text and keys go to the frame focused in it.
- 014cd90: The engine's command socket takes `debug_pipe`: a connection that carries Chrome DevTools Protocol messages for the desk's browser windows, so a script such as Playwright can drive them. Private windows are left out, and the shell's page unless asked for.
- 8c99222: Browser windows have a shield at the end of the address field. It shows how many ads and trackers were blocked on the page and turns protections off for this window only or always on the site, then reloads.
- b60c599: Electron apps' main processes run on the engine's Node (`chrome` with `ELECTRON_RUN_AS_NODE=1`), as on Electron: Domicile no longer ships a Node of its own.
- 78733ca: The default `browser.scriptlet_resources` is now uBlock Origin's scriptlets and the stand-ins its `$redirect` rules answer a blocked script, image or frame with, built and published by CI as `ublock-origin-resources-<version>` and pinned by their sha256.
- 24f66a6: Domicile's D-Bus names are under `com.domicile_desktop`: Miracast is `com.domicile_desktop.Miracast1` (was `net.domicile.Miracast1`) and the screen-cast picker is `com.domicile_desktop.ScreenCast` (was `org.domicile.ScreenCast`).
- 7867395: Screen Record records a microphone: the default one or one by name, mixed into the sound or on its own track, picked in "Record your screen" and remembered for the next recording.
- 6dbde4e: The MCP server's browser tools use more of what agents may already send a page: `browser_snapshot` takes `interactive`, `depth` and `limit`, `browser_find` takes a `role`, `browser_text` takes a `ref`, `browser_navigate` goes back, forward and reloads, `browser_screenshot` takes an `area`, and `browser_hover` moves the pointer over an element.
- e3ccef6: The shield in the address bar has a switch for each protection beside ad blocking: Hide cookie banners, Remove tracking from links and Hide your device's details. Turning one off asks how long, this window only or always on the site, and reloads the page, as turning them all off does.
- 014cd90: A shell can fill an app's login from the user's password manager:
  
  - `windows.loginForm(appId)` and `windows.fillLogin(appId, login)` find and fill the login form of a GTK or Qt app.
  - A `<webview>`'s `loginForm()` and `fillLogin(login)` do the same for an Electron app or a page.
  - A `<webview>`'s `askForLogin(request)` shows a login form for the password manager's extension to fill, and answers what it filled.
- 90e1c93: A shell's shader effect can draw an element through a mesh, a grid or instances placed by a vertex program; sample images; read array uniforms set per element; and draw as far as the screen. One whose outset holds through an animation animates on the compositor.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- 014cd90: Extensions can move a tab into a window of its own (`windows.create({tabId})`, as Vimium's `W` and Detach Tab do) and between windows (`tabs.move` with a `windowId`), without reloading its page. `chrome.windows` and `chrome.tabs` events fire as in Chrome. A browser window's `extensionWindow` is the window an extension made for it, or `null`.
- 2285afe: The engine's `chrome` runs as Node.js when `ELECTRON_RUN_AS_NODE` is set, as Electron's program does: Electron's Node, on the engine's V8, which Electron apps' main processes will run on.
- 082ddd7: The engine runs the scriptlets filter lists name with `##+js(...)`, in the page's own world before any of its scripts, from the config's new `browser.scriptlet_resources`: uBlock Origin's scriptlets unless set, built and published by CI and pinned by their sha256, and `null` runs none.
- 343876f: The engine blocks ads and trackers in every website's page, with adblock-rust and the config's `browser.block_lists` (EasyList, EasyPrivacy and uBlock Origin's filters unless set) plus the user's `browser.block_rules`. Each profile's `protections.block_ads_and_trackers` is `standard`, which blocks other sites' ads and trackers, `strict`, which blocks a site's own too and is a private profile's default, or `off`. Settings › Privacy chooses it per profile.
- e000f13: Agents can't move the pointer or focus while the user is at the computer. `domicile idle-time --json` adds `local_seconds`, which leaves out emulated input.
- bb1ebae: Settings and History follow the token overrides in the config's
  `shell_options.theme`, live. The compositor serves them to apps as
  `com.domicile_desktop.appearance`'s `theme-overrides` in its Settings portal.
  An app module applies them with `followThemeOverrides` from
  `@domicile-desktop/sdk-component-library/theme-overrides`, or reads them with
  `watchThemeOverrides` from `@domicile-desktop/sdk/theme-overrides`.
- 9f34661: Settings changes a config it cannot write until the desktop restarts or the file changes that setting, marking each change with Reset. The compositor holds the changes: `set_config_override`, `reset_config_overrides` and `config_overrides` on the control socket.
- 8fa0909: `domicile devtools` opens Chrome DevTools, console included, on the shell's page or a browser window's, in a browser window of its own. The agents' command is renamed `domicile call-devtools`, and agents can't drive a DevTools window.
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
- 2af23a9: The shell's page can no longer navigate away from `domicile://shell/`, or open a window. Show a site in a `<webview>`.
- 714f710: Settings draws each display profile's monitors as they sit on the desktop, to
  drag into place or move with the arrow keys. A new profile starts with the
  monitors plugged in. `which_monitors` answers each monitor's `mode`.
- 1726356: A shell can register SkSL shader effects, which `filter: domicile-shader(name, …)` and `backdrop-filter` draw over any element. viz compiles and runs them for the shell only, and drops one that hangs the GPU.
- ac8e8ca: Settings lists the installed icon and pointer themes, and sets
  `theme.font_name` and `theme.monospace_font_name`. `domicile-app-host` answers
  `themes` with what is installed.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.
- 2201078: The Scanner app keeps a film's tint and tones, so every roll of it scans alike.
- 28ccc38: The lists' procedural filters (`:has-text()`, `:upward()`, `:remove()`, `:style()`) apply in a website's page, with Brave's own script in an isolated world, in Standard and Strict.
- 014cd90: A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.
  
  - `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
  - `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.
- c62c1b2: Meta+Shift+T (`reopen`) brings back the window closed last, where it was: a browser window with its history and profile (`browser.restoreClosed`, `domicile.restoreClosedBrowserWindow`), an app's window by relaunching the app. Meta+T opens the launcher.
- 2af23a9: Shells can follow the pointer: `domicile.pointer.follow(onMove)` calls `onMove` with the pointer's place, at most once per frame, until the function it returns runs. The engine sends nothing while no one follows, and only the shell can follow.
- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- 90e1c93: A window says where it came from: `launchedFrom` names where the launch it answered started, as `launch(argv, from)` named it, and a browser window's `opener` is the window whose page opened it. A closed window's last frame stays while its `<app>` is in the page, up to 10 seconds.
- c9c4826: The engine reads a scriptlet's `permission` from the `browser.scriptlet_resources` file and runs one that needs a trusted list only for rules from uBlock Origin's own lists, those it keys `ublock-`, such as `https://ublockorigin.github.io/uAssets/filters/filters.txt`. Other lists and `browser.block_rules` never run one.
- 76a52f9: `domicile debug-pipe <name>` lets a script such as Playwright drive the desk's browser windows over the DevTools Protocol, once the user allows it full control. The config's `agents.debugging` turns it on; it is off by default, and turning it off stops the scripts in.
- 7839ab1: Shells can ask where the pointer is: `domicile.pointer.position()` resolves to the pointer's place in the shell page's CSS pixels, or `undefined` when it is off the desk. The answer is right over a browser window's page too.
- 8444ede: Add `domicile load-extension <directory>`. It loads the unpacked extension in the directory into every browser profile of the running desktop, or reloads it in place with the same id when it is loaded, and prints the id. The engine's refusal prints on stderr and the command exits nonzero.
- e3d7275: `onPage("displays", …)` in a shell's options shows an option or a group on that
  page of Settings. Manganese's are now on Appearance, Displays and Keyboard;
  options that name no page stay on Desktop options.
- 18e1778: A Scanner app: scan with every option your scanner has, arrange pages into documents, and save small, searchable PDFs or pictures. It opens from the launcher or with `domicile open domicile://scanner`.
- b2598cf: `domicile` commands, `domicile mcp` among them, find the desktop without
  `DOMICILE_SOCK` when it is the only one answering in `$XDG_RUNTIME_DIR`. With
  several desktops running they still ask for it.
- fa00e27: `domicile mcp` follows a desktop restarted under it. When the desktop its
  `DOMICILE_SOCK` names stops answering, its tools drive the one desktop that
  answers instead, and the user is asked to let the agent in there. With several
  desktops running, `ask_to_use_desktop` takes the `desktop` to use.
- 68fe399: `domicile open --agent <session> <url>` opens a new browser window held by the agent's seat, listed with `agent` so the shell opens it without the user's focus; the engine's `open_url` answers with the window's id. Manganese opens a window an agent holds in a group of its own beside the user's. `domicile list-windows` gives browser windows `focused` and `size` from the engine's new `browser_windows` command.
- 1fce39d: `domicile exec --agent <session>` and `domicile open --agent <session>` start a program whose windows open held by the agent's seat, without an activation token. The MCP server's `exec` and `open` use them. Manganese opens a window an agent holds without taking the user's focus.
- 02eb7a0: Electron apps' main processes run on Node instead of Bun: Domicile ships Node 26 beside Bun (the builder stays on Bun). Apps get Node's own `module.registerHooks`, so an app's first start no longer reads every script it ships, and VSCodium's window opens about 0.25 s sooner. `net.fetch` reads `file:` URLs as Electron's does.
  
  `@domicile-desktop/sandbox/sandboxed-env`'s `nodeExecutable()` finds Node on PATH past the `node` that `bun run` puts first, which is Bun.
- ebfa98f: A shell command an agent sends names the agent's seat (`onCommand(args, window, agent)`), and `ShellCommandHelp.agent` marks a command an agent runs on its own desk. In manganese, an agent's `workspace <name>` makes that workspace the agent's own: every window it opens opens there, and no screen changes.
- 55d3d53: Each protection beside a page's ad blocking, hiding device details and removing tracking from links, turns on or off for the page's site or its window with a `<webview>`'s `setPrivacyProtection(name, on, "site" | "window")`, and reads back with `privacyProtections()` and `privacyProtectionsSetFor()`; every protection is off where ad blocking is. The engine's `site_privacy` lists a site's protections beside its mode and `set_site_privacy` takes `protections`, and Settings' Sites you changed lists and clears them.
- 014cd90: History imports the history of Chrome, Chromium, Brave, Edge and Vivaldi profiles, and can take it out again.
- 014cd90: Change the keys of an extension's commands, or clear them, in Settings › Extensions or with the config's `extensions.settings.<id>.commands`: keys by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. Keys the desktop or another command holds are refused, and the command says who has them.
- 8afa27f: An Electron app the engine can't run doesn't open, instead of running on its own Electron: `domicile open --electron` shows a notification saying why. A host that fails or crashes shows one too.
- aecbd9d: `domicile completions` asks the shell for placeholders only it knows: `bindKeys` takes `onComplete(args)`, which returns the words that can follow. Manganese completes its workspace names after `workspace` and `move container to workspace`.

### Patch Changes

- 62c2323: A cast keeps what the TV has asked of the stream apart from the RTSP exchange that carries it, and the test client keeps its outputs apart from its window. Nothing changes in how either behaves.
- b166eff: An agent seat holds every window its agent used, by its seat or by ref, until the agent leaves or the window closes, so the shell marks each. `domicile hold-window --agent <session> <id>` holds one; the MCP server's `browser_` and `app_` acts run it before they act.
- 7b9b939: A click on a website's notification that opens a page opens it in a window of your desktop, or in the web app's own window, not in a Chromium window you couldn't reach.
- b204582: A Miracast cast ends when `domicile-miracast` stops, and its virtual monitor goes with it. TVs on the LAN are found again after Avahi restarts or starts late.
- 3e6f89a: Clicking a notification from an app that has a window open no longer starts the app a second time.
- 8cf8641: Presentation feedback names the monitor holding the most of the window, for its popups and subsurfaces too.
- d362c49: Notifications, tray icons, file dialogs, screen sharing and keeping the screens on work again after the session bus restarts, and when it starts after the desktop.
- 31a7f8a: A `<webview>`'s tooltip comes only from the frame under the pointer, as in Chrome. Entering a frame no longer shows the iframe element's `title` at a point in the frame's coordinates.
- f62a32e: The desktop still locks before the machine sleeps after logind was missing at start, restarted, stopped answering or refused it once.
- c9c4826: A download an Electron app places, such as one Claude stages in its own folder, no longer becomes the folder the download picker opens in next.
- 28da570: The engine reads the compositor's agent input, input method, extensions and browser profiles lines with the reader generated from the protocol too, rather than with readers of their own.
- c2c3ed3: A recording keeps going when its window or monitor changes size on GStreamer 1.24, as on Ubuntu 24.04. It could stop there with "Caps changes are not supported by Matroska".
- 014cd90: An async `Shell` that rejects says why, on the screen if it has drawn nothing.
  Listening for an event a namespace doesn't have names those it has.
- c7fa4cb: Apps and games hear every mouse button, so you can aim with one and fire with another, and a button no longer sticks.
- 965e277: A config value with a NUL character in it is refused, rather than ending the
  desktop.
- 0354eab: An agent can read a page or app of any depth, and one odd line from an agent no
  longer ends its connection.
- 48fc8bf: With `agents.web` on, the compositor waits for `domicile mcp --relay` to exit
  instead of checking every half second.
- d7a18a9: The file chooser portal's `SaveFiles` refuses a file name that is a path.
- 8084ae9: A shell with a `postcss.config` an installed Domicile refuses says to move it to `css.postcss` in a `vite.config`.
- b3e12ae: An agent's `batch` whose steps name no window answers what changed in the window they acted on.
- 55763ff: In Settings, a second display you describe yourself lands beside the first, instead of being refused.
- 3d875c0: AFFiNE opens and creates workspaces: an Electron app can send a message port through another one.
- 9dbdd36: The screens blank and lock again after a script that asks `org.freedesktop.ScreenSaver` to keep them on exits at once, and after xdg-desktop-portal restarts while an app keeps them on.
- 933aca5: An app the user isn't in can't take the keyboard by opening a menu, nor can any app while the desktop is locked: the menu is dismissed.
- 3e7fdbf: The shell goes on while the screens sleep. It could stop until they woke if it was drawing as they went off.
- 492810d: The Scanner app works from the keyboard: focus follows the view as it changes, Ctrl and the arrow keys size a box, Delete no longer removes the page being cropped, and buttons are named by the words on them.
- 68e1312: `domicile-scanner` makes scanned pages into files: small searchable PDFs, TIFF, PostScript, JPEG, PNG, WebP, PNM and text. It also reads pages from PDFs and pictures you already have. Domicile's packages recommend Tesseract and Poppler for it.
- 0877b9d: A window whose shell never sets its states is told to fill its `<app>` box, so
  a video player no longer has its film stretched over it.
- ad34b06: A file an agent opens in an app you already have running, such as Emacs, opens on the agent's own workspace.
- 4a57b25: `session.setProxy` and `app.setProxy` reject in an Electron app that names a
  proxy, which Domicile doesn't use yet. They resolved, and the app's pages went
  out directly from an app that showed itself as proxied.
- 0e036c0: Enter in the launcher on a file no app opens asks which of your apps to
  open it with, instead of saying none can. `apps.openers` offers every listed
  app that takes a file for such a file, and `AppChooser` takes a `note` over its list and
  `filterable` for a box that filters it.
- 9a7362c: Electron editors built on VS Code can make a request with `agent: false`, so Antigravity's AI sidebar loads.
- d90ad77: The engine logs what it gets past as warnings, not errors: GCM failing to reach its MCS endpoint while the network is down or changing, a page's WebRTC host lookup failing, and libinput's reports of a kernel's or device's fault, such as a touchpad's touch jump. libinput's client bugs stay errors.
  
  An Electron app's session finds its storage while the shell's first page is still opening, so an app started at login no longer logs "the engine named no storage path for a session: there is no shell".
- bb8c447: `domicile inhibit-idle` still keeps the screens on after the compositor restarts.
- 590d742: A web agent's connection to the desktop ends as soon as the agent closes it.
- 8fa0909: A `<webview>`'s `frozen` stops its page drawing while the view keeps drawing the page's last frame, scaled with the element.
- 253ea71: `domicile mcp --relay` and `--http` log each tool call's time on the desk and the size of its answer.
- c2231ca: A picker's anchor is in its `<webview>`'s coordinates, wherever the `<webview>` is on the desktop.
- 4e2a762: The flake's `manganese` and `simple` packages hold their shell's files, so a config can name `${manganese}/shell.js` as the docs do.
- c9c4826: A finished download leaves the desk's downloads once its file is moved, renamed or deleted.
- b948428: The error screen of a shell that doesn't build shows plain text, also when Domicile was started from a terminal.
- 9ad1ed8: A system call, a portal answer or an extension's menu that nests too deep no longer crashes the desktop, and a call whose text holds half an emoji gets its answer.
- 94194ca: The runtime sandbox removes a `process` listener another package added, as plain Bun does, and `process.listeners()` lists listeners as they were added.
- 1f69c47: Screen sharing: a saved "share this again without asking" choice now only lets the application it was granted to skip the share picker. A different application cannot reuse another app's saved screen-share choice; it is asked to pick what to share, as before the choice existed. After updating, each application with a saved screen-share choice is asked to pick once more, after which the choice is remembered again as usual.
- b08960f: After the `domicile` process is killed, such as by the out-of-memory killer, its desktop ends with it, so the next one starts.
- 63f17e3: The engine tells the compositor a buffer is free only once viz's GPU is done reading it, so a copy into it no longer tears the frame viz is drawing.
- fedd235: An agent let in to only some windows acts by ref only on what `app_snapshot` showed it in the window it names.
- 9e97085: A desktop whose browser died before its broker answered stays black no more. Such a browser never said `disconnected`, and the compositor knew an engine's pid only from its first page, so the restarted engine's page read as the dead one's and was never joined. The engine library now names the browser it dialed (`domicile_engine_browser_pid`, from `SO_PEERCRED` on the broker socket), and the compositor compares against it from the start.
- a6fd768: The lock screen's clock follows the 12-hour clock you pick in Settings.
- 014cd90: Pages get `pagehide` and `unload` at a poweroff or reboot, as they do at logout.
- 3c3ba97: An Electron app's `DownloadItem.getFilename()` gives the download's own name, as Electron's does, not its save path's, so Claude's downloads keep their names.
- f08ff0a: A native window whose new frame can't be shown, such as one waiting on an import the engine never finishes or refuses, gets its previous buffer back within half a second. Before, Google Chrome, which draws nothing until every buffer of its last frame comes back, froze until reopened.
- 7c34b72: "Downloads blocked" and "Popup blocked" in the address bar shrink to their icons in a narrow window, instead of running off its edge and covering the address.
- 8fa0909: File reads and writes, process streams, tray menu icons and audio cover art
  encode and decode base64 natively instead of one byte at a time.
- 9e11642: Logging in after a crash or power cut no longer sometimes waits 20 seconds and then kills an unrelated Chrome.
- 9ad1ed8: Native windows that were open when the GPU process restarts draw again instead of staying blank.
- 43c5900: A method an Electron app's preload exposes with `contextBridge` runs with the
  object it is on as `this`, as in Electron, so the page's call no longer throws.
- eaac4ab: A `browser.sites` host with a capital letter, or a path with a letter that is not ASCII, matches its site. Both were taken and never matched.
- 701bee0: Sharing or recording part of a window keeps showing the part picked when the window's scale changes.
- fca1fa9: An edge dragged past a tiled window's smallest size waits there until the pointer comes back to it.
- fa5ff85: Rambox opens instead of showing an empty window: an Electron preload can call `contextBridge.executeInMainWorld`.
- e3cf637: A `domicile` command whose reader has gone, as in `domicile logs | head -1`, ends quietly instead of panicking.
- bce811e: A `zwlr_screencopy_frame_v1` offers its first shm format and, from version 3, its first dmabuf format, each once, as the protocol says. `wf-recorder` 0.6 copies on every `buffer` event, so a second one made its second copy a protocol error and it recorded nothing.
- 96b3f7e: `nix run github:cprussin/domicile` downloads 14 MB of source, not 190 MB: the docs' screenshots and videos stay out of GitHub's source archives.
- 241b857: Looking at a browser window reads what its page notified, and an inbox's window what the inbox notified. An Electron app closes its notifications once one of its windows takes the keyboard.
- c281842: A tall picture-in-picture video, such as one a phone recorded, opens inside its screen instead of over the bar.
- 858ec7c: A recording of a window that closes ends with a finished file. With WirePlumber 0.5.18 and later it could fail and leave the WebM unfinished.
- 014cd90: A shell can find the element at a point of a window's page, let the user pick one with the mouse, and outline elements as the page moves.
- bc4eac7: An app's tray icon, notification or file dialog with a malformed part no longer ends the thread that reads it.
- 3efaed8: A screen recording that a GPU encodes records a monitor or region of up to 5K's pixels at its own size; one the CPU encodes stays at most 4K's. The compositor asks `domicile-recorder --encoder` which it will use before the cast starts.
- 2f72765: `domicile subscribe` ends as soon as what reads its output goes, not at the desktop's next change. One stayed behind each Electron app that quit or was killed, and `domicile open --electron` waited on it.
- 4e5685b: The screen recorder can't reach the network or start programs while it records.
- f221ee9: Setting a site's permission, to "ask" too, clears Chrome's count of requests left unanswered, so a site that Chrome stopped from asking asks again.
- 9ad1ed8: The desktop keeps running when the session bus goes away. Site notifications, file dialogs and screen sharing work again once the engine restarts.
- 8fa0909: Emulated text, as `domicile type` and the on-screen keyboard's taps send it, types every character a hand can type on the keymap: it holds AltGr for a key's third and fourth levels, holds Left Shift and Right Alt rather than the lowest key with the modifier's keysym, and types a character only a dead key has as that dead key, then Space.
- 6081abd: A cursor a game or a Wine program draws is the right size on a display with a fractional scale, such as 150%, and clicks land where it points.
- 8fa0909: The engine no longer logs as errors a page sized to nothing, a site's failed TLS handshake, or speech recognition that can't download.
- 3d1b3bd: An Electron app's `session.fetch` keeps the cookies each redirect sets and sends them on, and heeds `credentials`. `net.fetch` goes by the default session's cookies, and `net.request` by those of its `session`, its `partition` or the default session when given `useSessionCookies` or `credentials`. Its `end` and `write` take a callback in place of a chunk or an encoding, and a GET ended with an empty chunk goes out.
- 6f1f6ba: Printing a page range from a GTK app prints those pages, and a second print from the same app prints the copies asked for, not their square. An app that saves several files to a folder gets a new name, such as `image(1).png`, for one that is already there, rather than replacing it.
- edacdfd: The Scanner app refuses to save a page as text when Tesseract or its language is missing, instead of saving an empty file and letting the pages go.
- 6ea598f: `getScreenDetails()` lists the monitor a page is on once, not twice.
- 5a7ecfa: - Saving a config module no longer replaces the shell you put on with `domicile dev` or `domicile load-shell`.
  - A `domicile.ts` config with settings and no `Shell` starts on manganese, instead of on an error page.
- 9e97085: A copy's probe for a memory backing and a page's metrics order checks no longer log errors.
- cbd99ee: A shared or recorded part of a screen stays on its monitor when another one is plugged in or moved, and stops when its monitor is unplugged. A shared part of a window stays the part you picked when the window moves to a monitor of another scale. Remote control apps type capitals and symbols. An agent's keys go to the window it is in after it leaves a menu open in another.
- 8fa0909: The service sandbox allows `DMA_BUF_IOCTL_SYNC`, so the Cast mirroring service survives encoding from CPU-writable NV12 GPU buffers instead of being killed by seccomp on its first frame.
- cd7e775: Bitwarden offers a page's logins as soon as it loads, not only after focus leaves the window and comes back. Extensions no longer see the shell's own window take focus.
- 8eff441: A sandboxed package can send a child process, a worker or a port its own objects and what it received, and `structuredClone` them, again: they reached the clone as wrappers, which it refused (VSCodium's main failed to start).
- d3dcb84: A browser window an agent works in runs as shown on a hidden workspace, a screenshot of it is refused at once rather than timing out, the MCP server hints agents to work on a workspace the user isn't on, its batch results read a line a step, and manganese's workspace switcher dots workspaces an agent is working on.
- 6c0f9be: Automatic brightness stops easing when the room's light returns, instead of going on to a level the room has left. It works again after iio-sensor-proxy restarts, and holds no memory for each light reading.
- bf7d42e: `domicile-app-host`, which Settings and History spawn, is a crate of its own rather than a binary of `domicile-launch`.
- 13dbd28: A browser window's page runs `pagehide` and `unload` when the user logs out, for two seconds at most. Element no longer says it is open in another window after a quick log out and in.
- 432551b: Settings and History talk to `domicile-app-host` through types and parsers generated from its schema, which domicile-launch derives from its own types, rather than each app's own copy of what the host answers.
- 670090f: The block lists are fetched as soon as the network is up, and a list that has never been fetched is tried again after a minute, not an hour.
- 5e7d269: Signing in agents on the web is more robust: signing an agent out in Settings lasts while others refresh their sign-in, and a site's address must be one the dialog can name.
- e3cf637: `domicile mcp` names the build in `initialize`, and its `open` says when an address did not load. `domicile status` names each agent that is in.
- b3e12ae: Stopping the last agent no longer freezes the desktop when the accessibility service has hung.
- 014cd90: An extension from the Web Store that you uninstall while your other browser profiles are still installing it no longer comes back into every profile.
- 8fa0909: With `--video-capture-use-gpu-memory-buffer`, a camera's MJPEG decodes on the GPU straight into the frame's NV12 GPU buffer, instead of with libyuv into its mapping.
- eb50db0: Agents see in each window tool's description to open their windows on a
  workspace of their own, and an unknown workspace says they are 1 to 10.
- 67541c4: The runtime sandbox counts every `Worker` as `eval`, its own package's files too: a worker runs outside the sandbox.
- 1883c93: The runtime sandbox runs under Node too: `node --import=…/loader.ts`, and `sandboxedNodeArgs` for tests.
- 9ad1ed8: A window that moves a subsurface under another one, or a page that embeds a window as it reloads, no longer crashes the browser.
- c1352c5: `input.keyboard.repeat` can be set beside `input.keyboard.keymaps`, instead of the config being refused.
- 2ff0756: When the engine or compositor freezes and Domicile restarts it, its core dump is no longer cut short if writing it takes over 5 seconds.
- 554ad62: An Electron app can hand what its page sends it to a worker, `structuredClone` or `v8.serialize`, as on Electron: it gets the page's messages, a port's, `executeJavaScript`'s result and the debugger's as plain objects of its own, not proxies, which a clone refuses. Bruno creates and saves requests.
- 41d7119: Apps opened after the GPU process crashes and comes back can hand over GPU buffers again.
- 86b0209: The Nix package's engine wrapper puts libva and libpci on the library path. Chromium `dlopen`s libva for VA-API video decode and encode, and ANGLE `dlopen`s libpci for the GPU's PCI ids, which VA-API needs to pick the render node. Without them every decode and cast encode on NixOS runs in software. Some drivers, such as crocus on Haswell, still need the encoder to take frames from shared memory.
- a6ceb92: An Electron app's `clearStorageData` clears the storages it knows and skips the
  rest, as in Electron, so signing out works in an app that still names
  `appcache`. One unknown name kept everything.
- 9ad1ed8: A website that removes or hides a date or color input as it hears the picked value no longer crashes, and a page that goes away with its `<datalist>` list open is freed.
- 6de2f46: An extension that signs you in through a website, as many do with Google or GitHub, shows the sign-in page in a window of your desktop, with its address, not in a Chromium window you couldn't reach.
- 802f8f1: A desktop that started without its config module, for a mistake in it, names no evaluated settings until the module evaluates, so Settings says it can't be read instead of showing the last working copy.
- fe90add: The Scanner keeps its unsaved pages, presets and film stocks when Domicile is updated with Nix. Domicile's own apps keep one origin wherever an update installs them.
- 3a93c9e: An app can have 16 portal dialogs waiting; the next is refused, so one app can't fill memory and stall the desktop.
- b26f914: Ctrl+A in a file picker for several files picks every file listed, or every file the filter leaves.
- 03e6aaa: More Electron apps open: `buffer` has the `SlowBuffer` Electron's Node has, a CommonJS main is the process's main module, @electron/remote works, a utility process knows its `resourcesPath`, and an app can add to `JSON`, `Math` and `Reflect`.
- 9ad1ed8: A shell survives framing an SVG or XML file of its own and replacing a shader effect the GPU just lost, and an `<app>` given a new `app-id` shows that window even when the one before never connected.
- 75998e4: An Electron window whose preload can't be read opens without it, and `preload-error` and the page's console say why, as in Electron. `app.getPath` answers `assets`, `cache`, `userCache` and `userDesktop`.
- a05d614: - An edit to the file a linked config or shell leads to shows in Settings, also after the link changes.
  - The desktop reloads its config when the file a linked config leads to is edited.
  - An open folder picker or a log export holds up no other request to `domicile-app-host`.
  - Two quick temporary changes to one list both stay, and a field whose change is refused goes back to its value.
  - The code editor in Advanced keeps unsaved text while another page is shown.
  - **Add a site** takes http for `localhost` and other loopback addresses that name no scheme.
  - An extension that one profile refuses to turn on shows the profiles it did go on in.
  - A failure to read agents on the web is said once until it works again.
- aaea8da: Meta+drag moves a window and Meta+right-drag resizes it even when the button is pressed together with Meta or just after it. A press made with Meta held, and its drag and release, now reach the shell's page over a `<webview>` instead of the page in it.
- 014cd90: An Electron app that sends or reads thousands of messages without a pause no longer holds the browser's network thread, or risks overflowing its stack.
- d1310e7: Scanner and dictation start when Domicile runs from `nix run`.
- 9ad1ed8: An agent's clipboard goes with it, even when a page it used stays open.
- 01b2497: An agent's `open` answers once its page has a size, so a click right after it on a fresh desktop no longer misses.
- 564c964: Settings' Profiles and Extensions pages, and every page over a module config, show a change once the desktop has taken it up. Pointer themes in `~/.icons` are listed.
- 9e97085: Ad blocking no longer holds its filter lists' text in memory once the blocker is built: about 5 MiB less in the engine's browser process with EasyList and uBlock Origin's lists.
- efcf3eb: An agent the user shares only certain windows with stays on the site each shared browser window was on when it was shared: it may navigate a shared window only within that site's origin (scheme, host and port), and `browser_eval` is refused on a shared window. Reading a shared window with `browser_text`, `browser_snapshot` or `browser_find` is unchanged, and a window shared with no address, a native window, and a full-control agent are unaffected.
- 6f1f6ba: Screenshots, color picks and casts of the whole desk work while one monitor is asleep by name. That monitor is blank in them.
- e6e624b: Easier to read and to press. A new `dangerFill` token colors `danger` buttons, the same red in both themes and dark enough for white text, and `warning` is a step darker in light mode. The default browser profile is a darker teal, `#0f766e`. A tab strip's buttons are 24px square instead of 20px.
- 2dcbdf4: An Electron window whose preload is an ES module, such as Muffon's, gets `electron`'s names from `import { contextBridge } from "electron"`.
- 965e277: A program that sends the desktop a key, size, scale, refresh rate or wait far out
  of range no longer crashes or freezes it. A virtual monitor's scale goes from
  0.01 to 100.
- 7c1285d: A laptop with an NVIDIA card beside an Intel one on the `xe` driver, or an AMD
  one on `radeon`, always draws the desktop on the card its monitors are on. It
  could draw on the CPU.
- 9ad1ed8: A window drawn away from its monitor's corner can use a display plane of its own.
- 07fbb13: `DomicilePictureInPictureVideo.position` is where the video is as you read it, so a shell that reloads or draws its float again shows the right time.
- d5668aa: A shell that connects just as a notification, tray icon, portal dialog, theme or other setting changes now gets that change. It could be missing until it changed again.
- 8be666d: `Page.reload` from `chrome.debugger` on a desk tab reloads the tab. Chrome's
  reloads a guest's embedder, which for a desk tab is the shell.
- 564c964: History keeps answering while an import runs, offers to remove imported visits after an import that failed partway or whose browser is gone, keeps its list of sites while every site loads again, and removes any number of rows at once.
- ca4f635: An Electron app's native modules load and run on the engine's program run as Node: it exports Node's API, as Electron's does, and Node's calls into a module pass the official build's cfi-icall.
- 05b7917: `chrome.debugger` stays attached to a desk tab as the tab navigates. Chrome
  checks the attach again for the new page before it is the tab's primary one,
  and that check walked up into the shell and detached the debugger.
- 9ad1ed8: An Electron app or its page can no longer crash the desktop with a deeply nested message, an empty cursor, `clearData` of only its cookies or downloads, `setCodeCachePath` on a session in memory, a DevTools answer from a deeply nested page, or a DevTools `Browser` method other than `Browser.getVersion`.
- aaea8da: The user takes a window from an agent only by using it: a click, a touch, or a key the window gets. Focus passing over it, as Alt-Tab's does, the shell's own shortcuts, and the pointer moving or scrolling over it leave it with the agent.
- 1c53ccd: Looking at an Electron app on the engine reads every notification its process
  sent, also those it sends itself rather than through `Notification`, as Claude
  Desktop does: the host calls `Seen` on the notification server's
  `com.domicile_desktop.Notifications` interface.
- 6c0f9be: The Wi-Fi panel keeps a password being typed when the network's strongest access point changes, or when an access point, saved network or address goes away while it is read. Each `WifiNetwork` has an `id` that stays the same while it is in range.
- 0db21ed: No key or modifier stays down in a window: a key sent down twice is one press, and a key held as an input method takes the keyboard comes up in the window that heard it. An agent's second release of a key is dropped.
- b204582: - Locking lets go of a held mouse button, closes open menus and keeps the keyboard out of an app whose agent leaves.
  - A dictation of several minutes reaches the editor instead of being lost.
  - `domicile type --window` finds a window an agent is using, after a page's text field had the focus.
  - A screen recorder using wlr-screencopy keeps running when its monitor changes size.
- bec6046: A container query that was unknown while its container had no size is evaluated again when the root font size or the viewport changes. Before, its cached result could go stale, and engine builds with expensive DCHECKs stopped on `container_query_evaluator.cc`'s unit flags check.
- a97ccdb: The launcher keeps the lock's state through a compositor restart.
- fdf293c: An agent's desktop `screenshot` blacks out private windows, labeled "Contents
  hidden: private window": every private page, and what the shell marks
  `data-domicile-private`, such as manganese's private window titles and
  address bars and Back and Forward menus. A private page's popups, such as a
  `<select>`'s list, are blacked out with it. `domicile screenshot --fit` takes
  `--hide-private` for the same, and the engine's command socket answers
  `private_areas`. Reading the shell, `browser_snapshot` hides what it marks
  and any name holding a private window's title or address, and the engine
  refuses `browser_screenshot` of the shell while it shows a private window.
- 24d7db7: What an Electron app's pages, preloads and main process send each other keeps its kind: a `Float32Array`, an `ArrayBuffer` or a `DataView` no longer arrives as a `Uint8Array`, and a `Map`, `Set` or `RegExp` crosses `contextBridge` instead of arriving as an empty object.
- 82c4a80: A window opening while a DevTools client is auto-attached to new pages no longer stops the engine on `Check failed: zoom`.
- 2243710: An Electron app's IPC with its pages, its message ports and `executeJavaScript` go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The schema generators now write the schema `true`, any JSON value, as `unknown`.
- 2b66965: Plugging in a monitor while the screens are off no longer keeps the compositor and the engine busy until they wake.
- 7a271a0: The home-manager module leaves out a keyboard layout and monitor positions you don't set, so the desktop uses the computer's layout and places monitors side by side. `browser.scriptlet_resources = null` now reaches the config.
- dbdcf47: Electron apps that register an old-style `file:` handler, such as r2modman, show their own page instead of an error.
- 1107573: In an Electron app, an `about:blank` window its page opens takes a preload and
  Node.js only from `setWindowOpenHandler`'s options, as in Electron.
- 014cd90: You can drag from a page right after an agent clicked in it.
- e0eea8b: An extension switched back on while it reloads comes back on, and a hidden page draws its new colors however long a busy page takes. A `<webview>` logs whether each new surface it embeds waits for its page, and how long its tooltip waited. A keystroke-to-pixel run starts once the engine takes the window's frame, even with no commit after it.
- 4f01589: The brightness watch hears the kernel's backlight uevents through
  `files.watchDevices` instead of running `udevadm monitor`, so a locked desktop
  no longer runs `udevadm`. `WatchHost` needs `files.watchDevices` instead of
  `processes.spawn`.
- d3eca6c: A screen share into shared memory no longer waits for the GPU or copies its frames on the compositor's main thread, so the desktop stays smooth while one of a large monitor runs.
- ac9d357: A site's request for a permission, such as the camera, or to open an app takes no yes for its first half second, as the browser's other questions do.
- 0fce31c: An Electron app hears when its page takes or loses the keyboard, so `BrowserWindow.isFocused()` holds, `focus` and `blur` fire, and Claude Desktop no longer takes its tab back after the user picks another.
- 6706f18: Signal, Joplin, Ente, Legcord, Equibop, Filen, Hydra, ElectronMail, r2modman and other popular Electron apps open on their first run, without a restart of the desktop.
- 5f2ae3a: `tabs.remove` on a desk resolves once the tab is gone, `tabs.captureVisibleTab` answers for an idle desk tab, and an extension's download with `saveAs: false` saves without asking.
- 147efdf: A night-light tool's gamma table is read no further than the display's own length.
- ae3f757: A resumed screen recording shows what changed while it was paused from the resume, instead of the picture from before the pause until the source next changes.
- d32fb6d: The runtime sandbox reports each use of code under the policy list the security gate files it under (`eval`, `loadsCode`, `native`, `exposesHost`, `patchesShared`), and a file's entry in one list grants only that list's uses. A `Worker` that runs code rather than a file counts as `eval`. Electron's swap of Node's `_resolveFilename` for an app's `module.registerHooks` now happens in its hand-off file, under `patchesShared`.
- 1f20094: When the times for blanking and locking are far apart, both come on time after you use the desktop again, instead of minutes late.
- 1106e15: "Copy link address" and the like from an agent's right-click go to the agent's clipboard.
- 2730ca4: Dragging from one part of a native app's window onto an embedded video or preview no longer makes the pointer jump. A finger on an app's own title bar moves its window. A game or canvas that holds the pointer in part of its window holds it in the right place when the window draws its own shadow. Native apps are no longer told that the desktop has a window menu.
- adf32ec: Text you copy from a web page keeps its links, tables and formatting when you paste it into another page.
- 5bd6da6: A page the shell loads before the compositor's browser profiles reach the engine is blocked as any other: its requests wait for the config's block lists.
- 68d804f: Blanking the screens no longer tells Electron apps that their displays are gone.
- 2af23a9: `browser.pressTarget` presses nothing once the page or iframe its `ref` came from shows another document, and `view.loginForm()` finds no form in another site's frame that has no https address. A script connected through `domicile debug-pipe` can no longer turn off certificate checks.
- e7635d3: Apps made for castLabs' Electron, which has Widevine, open, such as TIDAL Hi-Fi: `components` is there, always ready.
- 003f7a8: A shell package that names a module it was published without, or names none, says so and how to fix it.
- 9ad1ed8: An extension you uninstall while no private window is open no longer comes back into every profile with the next one.
- c9c4826: Input from every device reaches the desktop in the order it happened: Meta pressed just before a mouse button comes first, so Meta+drag reaches the shell.
- 0079f93: A wrong Wi-Fi password says the network couldn't be joined and is asked for again on machines with NetworkManager, where it was saved and tried each time.
- 13d4851: Quitting an Electron app ends its in-memory sessions and its session cookies, as
  in Electron. They stayed until the desktop's browser ended, so the app's next
  start was still signed in.
- 00a65e7: A NUL character in a page's text field no longer crashes the desktop while an input method or the on-screen keyboard runs.
- 149556b: An app closing a screen cast session as the desktop ends it no longer deadlocks the portal backend. Both took the session's and the object server's locks in opposite orders, and the next share never started.
- e289db2: An Electron app's radio menu item unchecks the rest of its group when the app checks it, and a `MenuItem` in a template stays the app's own, so later changes to it show.
- 397385b: Agents find one fact, link or field on a long page with `browser_find`: up to
  20 lines, each an element whose words hold those of `query`, with a little of
  its text and its ref.
- 9ad1ed8: A window whose graphics buffer the GPU cannot import no longer blanks the browser and every other window.
- 6d0211c: A window moved to another browser profile by a link to a download loads its old page again there. It was left blank.
- a8addc4: An app that opens while no connection can be accepted connects once one can.
- f485600: History keeps answering while it clears browsing data.
- 8fa0909: A display profile can name a virtual monitor (`virtual-<n>`) to place it, so a headless desk of virtual monitors is laid out like real monitors. `domicile configure-display` finds virtual monitors too.
- 6c0f9be: On NetworkManager, a WPA3-only network joins with a new password, and an Enhanced Open network joins without asking for one.
- 2f21760: Middle click in a browser window no longer pastes a selection its app cleared, nor a password once the app it came from has closed.
- 89184a6: Small text in frosted dialogs, on picked rows, and red text buttons are easier to read in the dark theme.
- 9ad1ed8: A compromised website can no longer read the files in your home directory through the desktop's own URLs.
- c0ef8aa: An Electron app's menu bar, popup menus and message boxes go to the engine as lines its schema names, so the engine reads them with the generated reader rather than a parser of its own. The wire's C++ generator now declares ahead a struct that a list in it holds, as a menu entry holds its submenu.
- 48f069f: At most 64 copies and pastes run at once, sharing what was copied.
- 04984d5: `domicile-scanner` keeps running when Tesseract stops before reading a page, as it does without the page's language.
- 6e014aa: Selecting an area on screen works from the keyboard: Enter selects the middle of the screen, arrow keys move it, Ctrl and the arrow keys size it, and Enter takes it. Tab stays in the picker instead of reaching the windows under it.
- 014cd90: When an Electron app's page or window goes, its unanswered `invoke` and `sendSync` calls end with it instead of staying in memory until the app exits. A window that closes also takes its permission, sign-in and certificate questions with it.
- ec69bfd: An agent's keys in a browser window are the page's alone: the shell no longer hears them as the user's, so they no longer move the user's keyboard into the agent's window, and they run no desk, browser or extension shortcut.
- b3e12ae: Apps' accessibility support, which an agent turns on, goes off again on the next start when the desktop logged out or crashed with the agent in. It stayed on for good, slowing Qt apps and Firefox.
- 867fc2f: A program sharing the keyboard and mouse can't freeze it with an impossible screen edge.
- cf06eb3: The engine downloads only the components a page needs (Widevine, certificate revocation and transparency, origin trials, the autoplay list, hyphenation, Screen AI), never downloads Chrome's on-device AI models, never asks Google for the time or whether AI Mode is offered, and opens no connection to the search engine before a search.
- 9ad1ed8: Closing a page while its popup is resizing no longer risks a crash.
- 39ab528: An Electron app's sign-in and certificate questions, and its answers, go both ways as lines the wire's schema names. A certificate travels as its chain, leaf first, and electron-host nests it into Electron's `issuerCert` for the app.
- 014cd90: On a system that lets a program open few files, the graphics buffers the browser keeps for windows can no longer use them all up. They take at most a quarter.
- e687b71: `tabs.detectLanguage`, which Ghostery calls, fails with `not supported on a Domicile desk`.
- 014cd90: A screen cast or recording goes on when the desktop falls back to drawing without the GPU, instead of stopping dead or taking the desktop down with it.
- b9886ea: A request `navigator.sendBeacon` or an `<a ping>` makes is checked as `$ping`, so the lists' rules for tracking endpoints match it.
- 0390600: The engine's desktop event names and their `on<name>` handlers are written out rather than generated by a macro, so the security gate reads each one as it is. Nothing changes for pages.
- 68d804f: Quitting an Electron app closes its windows first, so an editor asks about unsaved files and saves its state. The app stays open when one of its windows does, or when it prevents `will-quit` to finish its shutdown.
- 9e97085: A desk that wakes after every screen went off (a lid shut, a monitor switched) takes keys at once again: the lock screen's passphrase field no longer needs a click first.
- f1f12a6: An Electron app's permission request handler and downloads go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too.
- fbb8e35: An Electron app that replaces `ipcMain.emit` hears its pages' messages on channels nobody listens on, so WebTorrent's download and play buttons work.
- ddafa71: Lockdown keeps `RegExp.escape`, so Claude Desktop 19's main process starts under the sandbox.
- 3415e55: The default `browser.scriptlet_resources` is `ublock-origin-resources-1.77.4`, uBlock Origin 1.77.4's scriptlets with those that need a trusted list kept, carrying `permission` `1`.
- 2af23a9: An Electron window with Node.js in its page no longer crashes as its preload uses `import()` or `import.meta`, as Signal's does, or as it closes with a file watch open, as Joplin's does.
- 338bc2a: An agent that chose no workspace opens its windows on one the user isn't on,
  and `open` and `exec` take `show_to_user` to open beside the user's instead.
- 34f4903: An extension's key pressed in a page runs its command in that page's browser profile, as in Chrome, and the page does not get it. A shell that listens for `extensioncommandpressed` runs it instead.
- e66610b: A private browser profile loads with its first private page, not at startup, so a desk that opens none saves the memory a loaded profile holds.
- 40a7dab: A frame sink not yet under a display no longer logs a begin frame stall at startup. A starved frame sink says when it recovers, and viz says when its begin frame timer ran a second or more late.
- 0bbad2a: Nushell completion takes its input as `place`, so nushell 0.116 and later load it without a deprecation warning. It needs nushell 0.116 or later.
- 5eccb6c: The MCP server's browser tools leave out text boxes that repeat their text, cut a snapshot at 1500 elements, and an act answers at most 100 lines of what changed. `list_windows` names the agent seat holding a browser window in `held_by`.
- 014cd90: More popular Electron apps run on the desktop's engine. Preloads get the modules and globals Electron gives them, `webUtils.getPathForFile` and `webFrame.executeJavaScript`; a page with Node gets `shell`, `clipboard` and its session's preloads; `webSecurity: false` and a page's reads from files work as in Electron; IPC carries what a structured clone does; a message box can show before any window; a page's web notifications show; and known apps' schemes register from the first start.
- 5d86276: An agent on the web whose refreshed sign-in is lost on the way can ask again, instead of signing in anew.
- e16d8a4: `domicile mcp --relay` says reaching the relay and getting its certificate at `info agents`, and its retries at `warn agents`, rather than on every desk. Its errors still show by default.
- 810c4e3: An Electron app run on the engine gets `USER` and `SHELL` from the user's passwd entry when the session leaves them unset, as a login gives them, so VSCodium finds the login shell and its environment.
- 1180ef4: A page open in the Scanner app, or being cropped, no longer flickers while the other pages are made ready to save.
- c3a3d94: An agent's activity names the page a browser window shows now, read from the page itself, rather than the title `list_windows` last gave.
- 0411585: A stopped Miracast cast ends about two seconds later even when the TV sends an unfinished message or stops reading, and the TV has 15 seconds to send a message rather than for each part of it.
- ed82ea5: A shader effect's arrays reach it while its filter animates on the compositor. The engine kept each `update` made during such an animation from the compositor until something else changed, so the example shell's cloth close effect only faded.
- f4fc058: A notification's icon and a wallpaper set by an app are read only from a file, never waited for on a pipe.
- 5f87aeb: A long file name in the downloads panel is cut short before its ending, such as `.pdf`, rather than after it.
- a2e14ba: `domicile` starts manganese when neither the command line nor the config names a shell. A fresh install logs in to a desktop without a config file.
- c721f7c: The compositor's side of the engine's C ABI is generated from the engine's headers by bindgen instead of being written out by hand, and a check fails a change that would break the released engine's ABI.
- d454139: Installing with Nix takes about 55 MiB less space: GTK, which the engine never loads, stays out.
- 9ad1ed8: Looking for a shell's private areas no longer waits forever on a shell that does not answer.
- 9ad1ed8: A website, a filter list or an extension can no longer crash or stall the desktop with malformed requests, repeated sign-in prompts, endless popups or deeply nested input.
- 93b10e5: `chrome.permissions.request` asks the user through the shell, as an `extension-permissions` prompt that names each permission, instead of failing with "Could not find an active window." Nothing but the shell's yes gives one, also for a permission Chrome gives without asking, and a locked desk gives none.
- dfd68de: A Miracast cast ends when the compositor restarts, and the TV is told to stop. The cast could stay listed, with notification banners hidden, until a reload.
- 987c8af: The engine's checks run it on flake.lock's glibc: `.#full` sets `NIX_LD`, and Chromium's nix-shell takes flake.lock's nixpkgs, not the host's flake registry.
- 86b0209: A window screenshot takes its size from the window's size in points and the density of its densest surface shown, up to 4 pixels a point. Waydroid draws an Android window as a one-pixel buffer stretched by the viewporter, with the app in a subsurface, so a screenshot sized by that buffer is a single pixel.
- c250180: When the engine and the compositor both crash, a new desktop starts without first restarting each one several times. Closing the desktop while one of them restarts closes it. An engine that loses the graphics card after hours of use starts again even if the compositor had restarted in the last minute, instead of ending the session.
- 41d7119: Text copied on a remote desktop now pastes into browser windows and shows in the clipboard history.
- 558ea38: With an input method such as fcitx5 running, a page hears a shortcut key such as `/` come up after it opened a text field. It took the key as held.
- 1953af8: `domicile dev` with a mistake in the shell, such as a typo in its entry file, says what is wrong and loads the shell once you fix it. It used to quit.
- 00a65e7: A paused `domicile subscribe` no longer stops the shell hearing of windows, focus and the lock. The desktop disconnects a subscriber that stops reading.
- 1ddb092: An extension that opens its own settings page opens it as a browser window, not out of sight.
- 850ae99: On a desk whose page is on a monitor other than the first, the engine knows where the pointer is. It was off by the monitor's place, which drew it in the wrong place in casts and recordings, and misled `pointerPosition` and `watchPointer`, pointer warps, and an agent's check for the window you are using.
- 3768ae7: An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
- 829da5b: The control socket is only ever there with its final permissions, also when a desktop has no runtime directory and it's in the shared temp directory.
- 8fa0909: A desk presenter's compositor takes its display's refresh as its vsync interval. A display without presentation feedback, such as a cast's virtual monitor, draws at its own refresh instead of viz's 60 Hz default.
- e93fb15: A desktop that ends while locked asks for the password on the console it was started from.
- 6c325eb: A native app that registers its tray icon again after the session bus restarts gets it back.
- 9e97085: A page's visits and input count toward its site's engagement, as in Chrome's tabs, so Chrome no longer revokes the notification permission of a site you use that notifies often.
- b34ed91: `casting(domicile).resume(backend)` lists the casts a page before this one started, and the cast bar item calls it. A `CastBackend` may have `resume`, and the Miracast service answers `Casts`. `engineCast` is one backend per desktop and mode.
- 31340ba: `show_to_user` applies to the window its call opened, not to those the agent's
  programs open after it, and the call answers with that window's id.
- 4e2a762: The docs name the AppArmor profile Domicile from Nix needs on Ubuntu 24.04+.
- 014cd90: With Web Bluetooth switched on, a page that asks for a device is offered those in range while the adapter is on.
- 41d7119: A menu made of several surfaces shows all of them in its first frame.
- ea57924: A window's subsurfaces are told the monitor, scale and color their window is at, so apps that draw in them, such as Firefox, stay sharp when the window moves or a monitor's scale changes.
- 1843012: An element passed between an Electron app's preload and its page through
  `contextBridge` arrives as the same element, not as an empty object.
- 68d804f: An Electron app whose listener throws still gets the engine's other messages, the desktop's display and lock changes, and its start: pages no longer load forever, a `ready` listener that throws no longer closes the app, and a `suspend` listener that throws no longer delays every later sleep.
- d25da8a: Text added to a screenshot is saved where it was shown, not a little higher.
- c195859: A remote desktop client that sends keysyms types the case it asks for while Caps Lock is on, unless it holds Shift itself, and a letter typed as its right Shift comes up is no longer a capital.
- a600e5f: An agent's press on a fullscreen button in a window the user is not in is refused instead of crashing the engine.
- e3cf637: `domicile focus-window` on a window an agent is using fails and says why. It did nothing and exited 0.
- 0f3235c: An app that opens a popup over itself is disconnected with a protocol error and no longer crashes the compositor.
- be7ab87: Settings keeps your changes on a desktop with no config file: the first one creates it.
- 7ae736c: A Bluetooth panel that locking the desktop closed stops its scan once the desktop unlocks. The scan ran until the panel was opened and closed again.
- 68d804f: An Electron app that cuts a title or message in the middle of an emoji keeps running, with `�` in place of the half.
- 7c6292d: `domicile` refuses a file that is not JavaScript or TypeScript, such as an HTML page or a packed package, before it starts the desktop.
- 299e69e: Four of the compositor's state types each keep one concern: the idle clock keeps what holds the desk awake apart, EIS keeps a client's granted devices apart, the global shortcuts keep their signals apart, and an engine frame keeps how it is shown in one place. Nothing changes in how they behave.
- b3c1616: A Miracast cast repeats a still picture every frame, so its sound doesn't break up and a change shows at once.
- 8fa0909: `domicile devtools` sends `Input.synthesizeTapGesture` and `Input.synthesizeScrollGesture`, so an agent or a test can tap and swipe a page made for fingers.
- aeb2a2a: A screenshot taken while a monitor changes size no longer crashes the compositor.
- 2b62924: Settings' hints say what each setting does in plainer words.
- c250180: `domicile export-logs` works when a journal line is over 4096 bytes. A desktop whose log file is on a full disk keeps logging once there is room again.
- 549119e: VSCodium runs on the engine. Electron apps' mains get `original-fs` and `module.registerHooks` (resolve hooks for `require`), and VSCodium's schemes register from the engine's first start. `domicile open --electron` follows wrappers into an app's own `sh` launcher, says when one exits without starting a program, and kills whatever following them started.
- 0f3235c: An agent's retry of its certificate is never missed, and a wait that runs out while one is checked no longer stops the retries.
- b91aeb7: Electron apps join the session bus again when it restarts: their tray icons come back, and their notifications, file dialogs and theme changes work.
- 58cb654: An Electron app whose window's own page has ended its process still hears the window resized, so Claude desktop's chat fits its window.
- 67fafaf: A web page, picture or PDF an agent opens from disk opens on the agent's own
  workspace, as a link does. `open` answers with the window a file opened in, or
  says that none of the agent's showed it.
- 53ced25: A hidden page draws its new colors when the desktop's theme turns, so it is not shown in the old theme first.
- c8e966f: `domicile --version` in a build that is not a release names its channel and commit, `domicile stable <commit>` or `domicile main <commit>`, in place of the last release's version.
- afb40ed: A setting changed on a full disk leaves the config as it was instead of emptying it.
- 71a8f67: Meta pressed an instant before a mouse button reaches the desktop first even when libinput reads the two in separate dispatches, so Meta+drag reaches the shell every time.
- 7ae736c: On iwd, `Wifi.connection` and a network's `connected` are set once the network is joined, not while it is being joined.
- fa20b78: An Electron app that hears `net.request`'s response with a callback gets it, so VSCodium's extension search finds extensions.
- ac6ac7e: `domicile.files.search` answers when the compositor restarts while it searches.
- 75608ac: **Sign out** in Settings › Agents also forgets the agent, so it asks before it uses the desktop again.
- 2af23a9: A page can be dark, go fullscreen or start WebXR in a window another page opened before the shell draws it. Each crashed the engine.
- d64da20: A browser window that slides, as in a workspace switch, keeps its page's place until the slide ends, so the page does not redraw every frame of the slide.
- 6484a1f: `--help` after a command's arguments shows its help, as in `domicile configure-display DP-1 --help`. `domicile-settings --help` and `domicile-history --help` say what they do instead of opening.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
- 4960a90: A recording of a window that changes size has black bars beside it, not green, when the GPU encodes it.
- fb28a6a: A new window hears its first size and that it is tiled in one configure. In a shell that sets no window states, such as the quickstart's, mpv picked a size of its own and its video was stretched over its place.
- fc2c072: The desktop reloads a config module, such as `domicile.tsx`, when a file that a link in its directory leads to is edited.
- 8b5787a: A hidden window a cast shows draws at most 60 frames a second, the fastest a cast reads. Paced by the engine, which takes a frame no display draws at once, it drew hundreds a second.
- 590c1db: The runtime sandbox checks the global `Worker` (Bun's) as `programs`, `env` and `eval`, as it already checks `node:worker_threads`' `Worker`: a worker runs outside the sandbox with every variable in its `process.env`, so a package needs those grants to start one.
- 05ec2b0: An Electron app's `session.setCodeCachePath` moves its session's code cache instead of crashing the engine.
- 8fa0909: A page that is not a site, such as an app module's `domicile://` page, sees the id and name of each camera and microphone the shell let it capture.
- 241dd55: A keyboard layout that doesn't exist, such as a typo in Settings, says so in a notification instead of being ignored.
- ef29639: When viz finds no image to draw for a window, the engine logs which image it was, whether viz waited for it, and when the GPU process made or destroyed it.
- 171e073: Installing with Nix takes about 70 MiB less space: Perl, which only two unused scripts needed, stays out.
- 0f29d4d: In an Electron app, a `loadURL` that another load or a link replaces rejects
  with `ERR_ABORTED`, as in Electron. It resolved once the other page loaded.
- 7e55522: An Electron app's page input, sound, menu-shortcut and user-agent requests, and what the engine says of its page (console messages, preload errors, cursors, held keys and mouse events, input events and the rest), go both ways as lines the wire's schema names. The engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator gives each struct a member-by-member `==`.
- 3831daf: When an app shares several windows and one of them closes, the bar's list of what is shared no longer keeps the closed one.
- 0f3235c: Sharing part of a window with a denser subsurface, such as a video, casts the part picked on its preview, instead of another part or the whole window.
- 27356f5: A native module's work queued on libuv (NAN's AsyncWorker, for one) no longer crashes the official engine's program run as Node. Nor does `process.report.getReport()`, which detect-libc calls to pick a native module's build.
- 469d0c3: The history keeps the pages visited in the last 10 seconds before a logout or a shutdown.
- 34f4903: An extension's item in a page's context menu runs only while that page is shown, so it never gives the extension access to a page opened after.
- 9ad1ed8: An extension allowed on a site such as an IPv6 address no longer crashes the desktop when a browser profile loads.
- 014cd90: When an agent leaves a page's file chooser unanswered, your own press in the page or the agent going cancels it, so the page's upload button works again.
- aaea8da: An Electron app's `win.focus()` or `webContents.focus()` asked before it heard
  it lost the keyboard is refused, so Claude Desktop stops taking its window back
  from a tab the user just picked in its group.
- 9005f0f: A screen share of one window shows its subsurfaces, such as the one Firefox draws its content into. A window that stays still when the share starts is shown too, unless the engine composites in software.
- 32a156e: A shell can focus a field as a page takes the focus, from the event that says so. The field looked active without being focused.
- 2af23a9: A D-Bus match goes on after its bus restarts. It streams `Listened.Missed()` once it has joined the bus again.
- ed8b921: A shell's keybinding whose key name doesn't exist, such as `Super+Retrun`, is logged as an error with its chord.
- 95fe4fe: `tabs.group` on a desk answers group ids from 1, as Chrome does: Claude in
  Chrome took the first group's id, 0, as a failure.
- 7fdc07a: An app in `electron.apps` started by its program's name (`domicile exec slack`, `slack` in a terminal) runs on the engine, not on its own Electron beside the engine's instance.
- 6c0f9be: Network interfaces show with the `bonding` kernel module loaded, and addresses show with a default route through several devices.
- 3d31e5a: A watch on a folder where more changes at once than the kernel keeps, such as an archive unpacked into it, tells of the folder itself, so the file picker and a folder of wallpapers list it afresh. They could stay out of date before.
- 8fa0909: A USB camera's MJPEG decodes in the GPU process with VA-API on desktop Linux, through ChromeOS's MjpegDecodeAccelerator path, instead of with libyuv in the video capture service. `--disable-features=AcceleratedMjpegDecodeLinux` turns it off.
- 5b2fe37: Extensions hear `webNavigation.onCreatedNavigationTarget` when a page opens a window or the user middle-clicks a link.
- 014cd90: An Electron app's protocol handler that streams faster than its page reads no longer fills the desktop's memory: the load fails once more than 1 GiB waits, and the log says why.
- 057f23c: `chrome.debugger` attaches to a desk tab as to a Chrome tab. Chrome's checks
  walked up into the shell that embeds the tab and refused every one, so Claude
  in Chrome could not take screenshots, click, type or run script.
- 014cd90: A touchpad turned off in the middle of a scroll scrolls again on the first try when it is turned back on.
- 014cd90: A `<webview>` whose own frame a page navigates as it opens stays without its page, and the browser keeps running.
- e6f1bff: Meta+scroll zooms the screen smoothly, instead of springing back between scroll events.
- cc62284: The engine's `presented_timed` callback adds when viz started the draw that showed a window's frame and when its swap ended. `guard-latency` asserts the commit-to-draw time, which leaves out the nested host's own frame.
- 459f8e0: Build a shell from its project's directory wherever `domicile` is started, so tools such as Tailwind 3 and Panda find their configs. The project's `bunfig.toml` and `tsconfig.json` no longer change how the builder starts.
- 12951c7: The compositor keeps its windows apart from what it tells the shell about the desktop around them, its displays, theme and portal requests, so neither can come to depend on the other.
- 76ee65e: A site's Open and Save pickers start in your home folder, not the one above it.
- 3d109a5: A page that goes while its `<select>` list is open no longer ends the engine. An extension's popup that closed itself with a list open did.
- 68d804f: An Electron app's `loadURL` to a `#fragment` resolves, one that turns into a download rejects, and `executeJavaScript` runs after either.
- 6a69aad: An agent you let in to only some windows can cancel a file chooser, but no longer answer it with files.
- 40fec90: A site that asks to read and write a file or folder asks once, and gets both when the user allows it.
- 2af23a9: A window gets only the key events the browser dispatches.
- 2342f0a: A window an Electron app's page opens takes the `webPreferences` Electron gives
  it.
- 9e97085: Sound and video start at once while a cast to a TV captures the desk's sound. The engine's audio thread waited for PulseAudio to wake it after listing the sinks to mute, which could take minutes, and every page's playback waited behind it.
- 2af23a9: An Electron page with Node.js compiles WebAssembly whatever its Content Security Policy says, and requires `electron/main`, as in Electron. Session's page needs both.
- 00a65e7: The desktop no longer waits for rtkit when the engine restarts, so a slow one doesn't hold up input and frames.
- 6c0f9be: A bookmark whose URL can't be parsed, such as `https://foo bar`, is refused with the config. It stopped the icons of the bookmarks and web apps after it from loading.
- e1a5efd: A page that starts over, as after a shell reload or an engine restart, gets the pointer lock and the cursor of the window under the pointer, and a button held through the old page is let go of.
- 40dd742: A window's frame viz gave back is no longer reported as kept, or taken back from viz, while the GPU still reads it. The engine now says when viz gives a buffer back (`returned`), apart from when its GPU reads end (`released`), and a busy GPU took long enough between the two to look like viz keeping the frame.
- 0f3235c: A shell or config is built again after Domicile is upgraded in place, as the deb, rpm and Arch packages do, instead of loading the module built against the old version.
- 9005f0f: A shot of one window draws its subsurfaces, nested ones too, where its frames draw them. Firefox draws its whole window into a subsurface, so a shot or preview of it shows the window instead of nothing.
- 68d804f: A page of an Electron app gets an error when its `sendSync` listener throws or an `invoke` answers with what can't be sent, instead of waiting forever. Messages on a channel named `error` arrive.
- 9ad1ed8: A monitor on a dock redraws all of its screen after it skips frames, and a night light change is not lost with them.
- d32e96e: `domicile-scanner` makes scanned pages into finished pictures: cut out and straightened, turned, with levels, color and clean-up filters, in color, gray or black and white. It also finds the pages and photos on the glass.
- 0a79162: An MCP session that calls nothing for two minutes lets go of the desktop, and the server tells agents to call `stop_using_desktop` before waiting on anything else. `browser_click` at a point, `browser_drag` and `browser_scroll` read the page's scale with `Page.getLayoutMetrics`, which agents are allowed, rather than `Runtime.evaluate`, which the engine refused.
- f46ea49: Pressing Enter in the launcher right after typing no longer opens a file or app that matched only what was typed before.
- 27bee5d: An app that asks to capture a region past the desktop's last coordinate is refused, not given the wrong region.
- 59ced81: A window a page opens starts in the page's browser profile, whatever its site.
- 1229b15: `domicile key` takes a chord as shells and `domicile list-bindings` write it, such as `Meta+Shift+Return`.
- 567ec1c: In Electron apps, a page's title is told apart from its window's, a group of
  menu radios starts on its first, and a wireless mouse's battery no longer counts
  as the computer's.
- 3e5e3ff: Electron apps on Domicile:
  
  - A message box shows when the app has hidden its windows, such as to its tray.
  - An app whose `quit` listener throws still exits.
  - `net.request` says when the connection is lost partway through a response, and tells of each redirect with its headers.
  - A program kept beside the app's archive stays executable.
  - A session hears of the spelling dictionaries already loaded when the app starts.
- 088a538: Closing a browser window again while its page's `beforeunload` question is up keeps the window until the question is answered. Half a second after the first close, a second one closed the window and lost what was in it.
- 014cd90: The GPU process keeps its seccomp filter when the graphics driver has threads of its own, as AMD's does.
- c281842: A screen recording that fails, on a full disk say, tells you so in a notification. So does a screenshot started from the launcher.
- 1a070ad: The sandbox's loader checks a process's graph without zod, about 4 MiB less memory in every sandboxed Bun process.
- 9ad1ed8: A window whose graphics buffer starts partway into its memory is drawn.
- 746930d: Each sandboxed Bun process loads only its own entry's module graph (`sandbox-graphs/<entry>.json`), so an Electron app's processes no longer hold the builder's modules: about 50 MiB less for VSCodium's four processes.
- 0c34070: Undocking no longer logs `Failed to commit properties for page flip` as an error (now a Displays debug line): it was the GPU turning off an unplugged monitor's planes, which the kernel refuses and the next step does anyway.
- 3e77515: A tab an extension opens with `tabs.create` is the active tab when the call answers, unless it passes `active: false`, so an extension that then asks for the window's focus, as AdGuard does, brings the new tab forward and not the old one.
- 5964836: An Electron app hears `display-added` only for displays that come after it starts, and `getDisplayNearestPoint` gives the display a shared edge belongs to. `shell.trashItem` keeps a file already in the trash without its trash info. A sign-in or certificate listener that throws no longer leaves the page waiting, a `webRequest` filter matches a default port or an IPv6 host, and `utilityProcess` sends a message as it was when posted.
- 383c0a9: `domicile trace` records with the machine's own Perfetto, in `/usr`, where Domicile ships none, and says how to get one.
- b3e12ae: An agent whose compositor restarted asks to come back in on its next tool call, instead of being told you stopped it. `domicile agent` exits 3 when you stop the agent, and 1 when the desktop goes away.
- 1c4f18b: The desktop keeps running when an app asks about a monitor that has gone.
- f01ffd4: A browser window a shell opens and focuses gets the keyboard on a busy desk too. If the shell heard late that it had the focus, it took the keyboard back from the page until a click.
- 014cd90: A page no longer lists a cast's sound as a microphone, "Screen cast sound", which a call could switch to when a share started, muting the person sharing.
- 71e9725: An uncaught exception in a sandboxed Bun process goes to the process's own listeners, as in plain Bun, so an Electron app keeps running past one as it does on Electron. SES's own listener exited the process, which closed VSCodium a few seconds after it opened. One that no listener hears still ends the process, now with exit code 1 instead of 255. Rejections nothing handles are reported as before.
- 5293fc3: `chrome.windows.onFocusChanged` names the window whose page took focus.
- 7aec2f9: The runtime sandbox now counts `CLASSPATH`, `GEM_HOME`, `GEM_PATH`, `BUNDLE_GEMFILE` and `BUNDLE_PATH` in a started program's environment as running code, like `PYTHONPATH`, `NODE_PATH` and `PERL5LIB` already were: each tells a runtime (the JVM, RubyGems, Bundler) where to load code from, so setting one for a child reaches code a package's policy must grant.
- 503644f: What an Electron app's page sends as it reloads or goes to another page (`pagehide`, `unload`, Node.js's `exit`) reaches the app. A `<webview>`'s `askForLogin()` settles when its page is stopped or crashes.
- c9c4826: `domicile screen-record --display`, `--window` and `--area` record with no picker, with `--no-sound`, `--microphone`, `--own-track` and `--seconds`, through the `screen_record` system call's `scripted`. The picker's answer takes `seconds` too: `PortalAnswer.ScreenCast(sources, { microphone, seconds })`.
- f295ea7: The Print portal tells an application to put its pages in the document once, since the print job makes the copies.
- 0c61d96: The Electron socket's window and navigation lines come from one schema in app-host-electron: its request types and event parsers, and the engine's reader and writer of the same lines, are generated from it rather than each side keeping its own copy. A request with a missing field is refused with the path of what is missing.
- f3c57b8: The Print portal and the printing beneath it are one crate, `domicile-portal-print`, rather than two the compositor depended on side by side.
- 7774893: A STUN server that refuses a binding request is logged as a warning, not an error. The engine can now patch deps Chromium checks out on its own, such as WebRTC, from `platform/core/engine/deps/`.
- 014cd90: An HDR display keeps its colors when another monitor is plugged in or the displays are read again, and turning HDR off puts the monitor back in SDR.
- 014cd90: The browser keeps running when it cannot listen for a restarted compositor, and tries again each second.
- cc3addc: File pickers and other portals keep answering when the screen locks as an app asks to keep it awake.
- b5c3cb5: When an application copies several large images at once, the desktop shrinks one at a time, since each can take about a gigabyte.
- 2af23a9: An Electron app that asks for a zoom, search, preconnect, input event or
  partition out of range no longer crashes the engine, and a slow list of cameras
  is waited on for 2 seconds rather than 10.
- 014cd90: A second finger or another mouse button no longer moves or drops what is being dragged.
- 54549cd: A password that a native password manager copies and marks as one, as KeePassXC does, stays out of the clipboard history, and off the clipboard once that app closes.
- e3cf637: `domicile --agents-full-control` warns as the desktop starts, and of each agent it lets in, whatever the log levels.
- a2fa70e: Screen recording takes the cast's frames as dmabufs and codes each one as it comes (`gf-group-size=1`), so a GPU records a 5K monitor at full frame rate. Before, it copied each frame into system memory and the AV1 encoder held 32 frames at a time, about 3 frames a second at 5K. A frame that still comes in system memory becomes NV12 on the CPU before the GPU uploads it.
- b326231: A remote desktop app you allowed before asks again when it wants more, such as the clipboard, instead of being refused without a word.
- 2af23a9: A shell's fetch with the user's cookies no longer stops an engine built with checks. An answer may be 5 MiB, down from 8.
- d352f04: An agent's screenshot and `domicile screenshot --hide-private` black out only the private window, not everything from the screen's top left corner to its address bar. What an element marked `data-domicile-private` hides with `clip-path: inset(50%)`, as component libraries hide a form's input, covers nothing.
- 8fa0909: A VA-API encoder takes shared-memory frames where the GPU cannot allocate the mappable NV12 frames the encoder asks for, as on Haswell with stock Mesa crocus, and uploads NV12 from shared memory. A Cast to a TV from such a machine sends video.
- 014cd90: Coming back from another console redraws the whole screen on panels and docks that update only what changed.
- 28da570: The engine writes its own lines to the compositor with a writer generated from the compositor's protocol, and a check fails a line read or written by hand where the generated code has it.
- 9ad1ed8: A page that locks the keyboard in a nested desktop no longer ends the desktop.
- 8bf1389: An Electron window made with `show: false` shows when the app maximizes or minimizes it, as in Electron. `app.focus()` focuses the app's first shown window and leaves hidden ones hidden. Reload loads a page at an address with a `#` again, and Force Reload skips the cache.
- 3838b39: `pressesAccelerator` and `acceleratedBy` match a letter, digit or punctuation
  key by what the keyboard layout types, as Chromium does, so Dvorak's Ctrl+F is
  the key marked F. A non-Latin layout's key still matches by its place on a US
  keyboard.
- e76ab78: A shell that focuses a `<webview>` gives the keyboard back to the frame of the page that had it. The browser focused the main frame, so an editor in a frame lost its caret.
- 80db3ab: - A `lock.pam_service` this computer lacks no longer stops the desktop from locking: the `domicile` service is used.
  - A locked desktop switches only between the config file's keymaps, and an edit of them waits until it is unlocked.
- dbe7447: An image dragged from a page into another page, such as another browser window or an Electron app's window, drops as an image file, not only its link.
- 34759d0: A recording that PipeWire stops under ends with a finished file.
- 4521f7e: Electron apps read `powerMonitor.onBatteryPower` fresh each time, instead of the value it had when the app started.
- ac29dfb: A link opened in a new window loads as the page's, as in Chrome, not as if you had typed its address.
- 0f3235c: `browser_key`'s `Space` sends the DOM key `" "`, so it presses a page's focused button or checkbox.
- bf7d42e: The desk's logging (lines, levels, the journal) is the `domicile-log` crate, the XDG base directories are read in one place in `domicile-xdg`, and the desktop names an exported log file.
- 229ac55: A network drive in the home that stops answering no longer keeps new files out of the launcher.
- 1006976: A window frame held for its fence or while viz is behind draws the subsurfaces committed with it, not ones set for a later commit.
- 2c19037: The install steps trust only the keys Domicile signs with now, and pacman checks the signature of Domicile's package list. The 1.4.0 notes say how to remove the old key once you have updated.
- 67541c4: Sandboxed package code needs a `native` grant for `Bun.file` and `Bun.write` of a local file by name, which could reach the process's own files under `/proc`; `fs` checks those instead. The Electron host serves and logs files through `fs`.
- 8c1f8b5: The Scanner app arranges and saves pages kept from last time without a scanner, and undoes removing the last page. "If a name is taken" replaces or asks as chosen, no two files get one name, and a file sent to another app no longer replaces the last one sent. "Keep unsaved pages" stays off once turned off, and saving a preset keeps the PDF password. An open page's buttons and the Delete key act on that page alone. Pages that can't be made ready to save are tried again.
- 207b984: A sandboxed package can promisify a checked function (`child_process.exec`) more than once.
- cb357cb: `domicile.pointer.warp(x, y, onlyOver, unlessOver)` moves the pointer only while it is over one of the `onlyOver` boxes and not over `unlessOver`; the engine checks. `onlyOver` is required. Manganese passes every other shown window's frame, so switching tabs or moving focus with the pointer over the top bar no longer warps it.
- 837dc71: The runtime sandbox checks a proxy variable (any scheme's `*_proxy`, `CURL_HOME`, `WGETRC` and the like) in a started program's environment as endpoint `{}`, as it does one set in `process.env`, and a package manager's settings (`npm_config_*`, `YARN_*`) as programs `{}`.
- 2687417: `domicile-scanner`, the service the coming Scanner app spawns, finds scanners through SANE, sets their options and scans pages to PNG files.
- 014cd90: A busy shell that gives a browser window the focus right after a click can still focus its own fields. The engine no longer follows a focus change older than the shell's own.
- 3cc90d9: `nativeImage` reads the pixels of a 4K PNG in about half a second instead of four, while the app's main process waits.
- 6c3a490: A page waits 50 ms between tries to reach a compositor whose socket is full, and gives up after 30 seconds, instead of retrying nonstop.
- 014cd90: A logout that signals every process at once ends the engine cleanly, so the next login does not count a crash or lose the last page data.
- 7edfb42: Compiling Domicile's own processes for the sandbox takes about a fifth less time.
- 67541c4: Sandboxed package code can't read or write the process's own files under `/proc` through `fs` (its variables, its memory) without a `native` grant.
- 9ad1ed8: Closing a window after the GPU crashed its way into software drawing no longer crashes the browser.
- 9ad1ed8: A camera with odd-sized frames, or an unusual Mesa driver path, no longer crashes the GPU process.
- 3ea3041: Text, links and files drag from one native window to another.
- 0f3235c: `domicile help` names `DOMICILE_SOCK`, the variable that reaches the desktop, and says what `open --electron`, `exec --agent`, `hold-window`, `list-windows` and `type` do.
- 8fa0909: On Ozone-DRM the browser answers whether a CPU-mappable NV12 buffer can be allocated, from GBM on the card's render node, and the GPU process skips its own probe. `--enable-native-gpu-memory-buffers` no longer hangs the GPU process at start-up.
- 3f5b54a: Agents read a page's words with `browser_text`: plain text, a fraction of
  `browser_snapshot`'s size, with what a page lays out inline kept on its line,
  cut at 40,000 characters and read on with `from`. `browser_snapshot` is cut at
  40,000 bytes too, and marks invalid fields.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- 3990d76: A screen recording that is paused and resumed keeps what is recorded after the resume, and stopping it finishes the file. A pause now leaves what is captured until the resume out of the file instead of pausing the pipeline, whose PipeWire frames kept their own timestamps and so waited out the pause after every resume.
- b3e12ae: An agent can read an app that has an element that cannot be read, such as a LibreOffice Calc sheet: the outline leaves the element out or says so. A frozen app answers an error in seconds, instead of hanging every later tool call.
- 2af23a9: A crashed page drawn in another `<webview>` still says it crashed, instead of coming back blank.
- 9e26adc: `watch_devices` for `net` also hears global addresses and the IPv4 default
  route added or removed.
  `watchAddresses` rereads on those instead of every 5 seconds, and no longer
  takes an interval.
- cd7e775: The engine no longer logs errors for an rtkit request on a thread that already ended, or a page's WebRTC TCP socket dropped by the network after a resume, and logs hiding the pointer once per change.
- 7ae736c: A volume slider that was moved shows the volume when it returns to where it was before the move. It showed the level it was moved to.
- b3e12ae: A TV reachable over both Ethernet and Wi-Fi stays in the cast list when one of them goes.
- 5125095: Bitwarden's menu still opens after it fills in an app's login: the page it filled stays, hidden, until it is done. `ModalDialog` takes `keepMounted`, which keeps its contents mounted while it is closed.
- b3c1616: A stopped Miracast cast waits two seconds for the TV to tear it down, not 15.
- fe30a38: An Electron app gets Electron's behavior where it closed, hung or saw an error:
  
  - A permission, `webRequest`, `login` or certificate callback given `null` or another value that isn't a boolean is read as Electron reads it.
  - A page's request fails when its `protocol` handler answers with no response, or its path has a stray `%`.
  - `session.fetch` drops a cookie the engine refuses and gives the response, and keeps a redirected response's cookies for the site it came from.
  - `net.request` with `redirect: "manual"` follows a redirect when the app calls `followRedirect()`, and otherwise fails.
  - `net.isOnline()` answers when a network link goes away or the bonding module is loaded.
  - A message sent to a utility process as it dies is dropped.
- 2b17aa3: An Electron app's `app.getLocale()` is the language of Chromium's own text, `de` for `LANG=de_DE.UTF-8` and `en-US` for `C.UTF-8`. `getPath("logs")`, `"sessionData"` and `"crashDumps"` follow `userData` until the app sets them, and `app.exit()` says `quit` with its code.
- 90cdbc5: `domicile type --window` and `domicile key --window` wait until a native window has the keyboard when a browser window had it, instead of typing at once.
- a2bf607: Editing a file a shell's or config's CSS names with `@import` or `url()` builds it again, a build that failed partway is never loaded from the cache, and builds leave no `domicile-config-*` directories in the temporary directory.
- 77108a2: Opening an Electron app that is already running no longer signs it out. The
  second process hands over and quits, and took the session cookies with it.
- 4f2a60e: A broken icon theme or Electron app no longer ends the program that reads it.
- 72548d7: A config module that doesn't build says why, with the file and line, instead of only "Bundle failed". So does a shell with a syntax error.
- 4eeeda5: A recording with a microphone starts on PipeWire 1.0, whose GStreamer source has no `provide-clock`. Every recording runs on the system's clock.
- c69ff2c: An app module may show pages in a `<webview>`, as the shell does, in storage of its own, but never use `<app>` or `canvas.embedExternalSurface()`, which stay the shell's. A site in a `<webview>`, the shell's or an app's, can't nest a `<webview>`. Guards say so.
- 8fa0909: Under low memory the kernel kills pages before the shell: the shell's renderer takes the browser's own `oom_score_adj`, and pages keep Chrome's 300.
- c439534: An icon theme's `index.theme` is read only from a regular file of at most 256 KB. A lookup searches at most 64 themes, and 2,000 directories of each.
- 3dc7a94: A cast shows what its window shows. A view an Electron app closes or moves leaves the picture at once, and what changed while the viewer was paused is sent when it resumes. A frame that waits on a new view no longer keeps a core busy, and one cast's slow viewer no longer delays another cast's last frame.
- b3e12ae: A desktop tool called with too much text, or a NUL character, answers an error, instead of ending `domicile mcp` and every tool with it.
- 9ad1ed8: A window that keeps moving its subsurfaces while the display sleeps no longer piles up frames.
- 40a7dab: A `<webview>`'s `favicon` off the web, such as an extension page's, is a PNG `data:` URL, so the shell can draw it.
- 04f0017: Restarting the session bus, as `systemctl --user restart dbus` does, no longer ends the desktop once a key was pressed. On a computer with dconf, the engine's GLib connection to the bus ended it.
- 69ba10f: What a page sends as you leave it is checked as that page's request, in its own mode, and is not counted on the next page.
- 6c16a52: Agents on the web connect over TLS with post-quantum key exchange.
- 773d9a8: Clicking on the overview, a dialog or a screenshot's markup over an agent's window no longer pauses the agent.
- 853427c: A cursor a client draws on its own surface keeps reaching the chrome when it redraws it after the pointer has moved over its window. Pointer motion no longer forgets the surface the client set on enter.
- 38f7d43: An agent you share only some windows with can't close a window without naming it, so narrowing what an agent reaches holds for the window its keyboard was in too.
- c0977fe: An Electron app's `webFrame.setZoomLevel` and `setZoomFactor` zoom its page, as Electron's do, so Ctrl+= and Ctrl+- work in VS Code. They only kept the number.
- 6b002e5: The buttons of an Electron app's message box no longer show the `_` that marks their key, as in "Do_n't Save".
- dfd68de: Reading a file at an offset past 2 GiB is answered. The launcher's preview of a WAV written to a pipe, or of a large MP4 with its index at the end, no longer waits forever.
- fb2ccb8: An agent that signs in to `domicile mcp --http` from this computer may come back on a different port each time.
- fafd645: A `<webview>`'s login form is found and filled when its fields are in a web component's shadow tree.
- e8b1947: The latency run counts a commit that came within an eighth of a frame of the key as its answer when the probe pixel changes after it with no commit since. kitty 0.51 answers that fast, and every such round was dropped as moved before the answer.
- 2fe3aa1: After a copy too big for the clipboard history, the history lets you pick the
  copy before it again, and removing that one leaves the clipboard alone.
- 4101e49: The notification about a mistake in the config goes away once the config loads, also when it was shown at login or after a compositor restart. A later one takes its place.
- 4e2a762: A `stable` package's version is `<release>+<date>.<time>`, so apt, dnf, zypper and pacman don't replace it with the older release.
- 9ad1ed8: A touchpad gesture and an edge swipe at the same time no longer crash the desktop: the second one takes over.
- 014cd90: `domicile focus-window <id>` focuses browser windows, and `domicile key|type --window <id>` types into them once the keyboard is there. Both took only native windows.
- 3c1c8ef: Filling in a login types the username where a sign-in form keeps that field in
  a web component and its password outside one.
- e011b27: An Electron app's page calls, and the results and DevTools events that answer them, go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator carries a JSON object open to any key as a `base::DictValue`.
- 6f1f6ba: Input sharing apps such as Deskflow can cross at the right and bottom edges of the screen, and a key or button held as the pointer crosses is let go of in the window it was held in. A remote control app reaches a monitor plugged in while it is connected, and its clicks keep landing where it points.
- 014cd90: Changing a monitor's scale no longer restarts the desktop on an engine with checks on.
- 2d3e086: `pair` makes the adapter pairable until it is done, so BlueZ keeps the pairing once the device disconnects. It takes the desktop's `session` too, to end that at the unlock when the desktop locked meanwhile. `onceUnlocked` asks again at each unlock for what the lock refuses.
- 2af23a9: On a console, Caps Lock works in pages and browser windows, and lights its key.
- bce811e: A desktop on a second tty gives the session back to another compositor that still runs on the first, such as niri, when it exits. It sets that compositor's variables in the user manager and on the session bus, restarts the portal frontend under its name, and stops only `domicile-session.target`. A desktop that never comes up gives back the variables it replaced.
- 1ae438a: A Miracast cast takes the connection of the TV it was started for, and waits for it past any other.
- 985afe5: A `<webview>`'s login form takes its username from the password's own form, and never from a search box.
- 8fa0909: A monitor unplugged on a tty leaves the display list before new or changed monitors are added, so the compositor never advertises an output with no name.
- ee26dd2: The engine's and the SDK's lists of cursor shapes, display rotations and themes are generated from the compositor's protocol, so none can drift from the others.
- ec44b07: A browser window that moves on to another browser profile before its page came
  no longer loads the page it left, unseen, in the profile between.
- 24a90e5: A window the page does not draw, such as a background tab, keeps its frame rate while a cast shows it. Viz throttled its undrawn frames to a second apart.
- 004c2d4: When a shell's first build fails, the splash is told why before the log says so. A test that read the splash on the log's word sometimes found the step before.
- d2812c8: A file that reads as text but whose type no app opens, such as a PEM key
  (`application/x-x509-ca-cert`), opens as `text/plain`: `domicile open` runs
  its default, and `openers` offers text/plain's apps. An app for the type
  still comes first.
- 741ab35: A picture or frame ad blocking stops takes no room on the page, where it left a blank box or a broken picture.
- 22ae676: `domicile screenshot --hide-private` writes its file once the picture is finished, and leaves none when it fails.
- a77e445: Fingerprinting protection now always changes a canvas a page reads back, however little of it is drawn. Before, it picked pixels from the whole canvas and skipped clear ones, so a mostly clear canvas came back unchanged for about one site in thirty.
- 8acbb65: Edits go to a named frame rather than the focused one, so they land while a menu the shell draws has focus: an Electron app's `replaceMisspelling`, `replace` and Edit commands go to its page's last focused frame, and a `<webview>` context menu's edits to the frame it was over. A spelling suggestion chosen from an app's own context menu replaces the word, and its menu bar's Edit commands edit the page.
- 6ddb9de: `tabs.create` opens a tab when an extension passes `index`, `openerTabId`, `pinned` or `splitWithTabId`, which the shell decides, and a blank one when it passes no `url`. `tabs.update` ignores `pinned`, `openerTabId` and `autoDiscardable` the same way.
- 68047f6: WebTorrent opens: an Electron window takes the page methods it forwards, such as `send` and `reload`.
- 2af23a9: An Electron app's sandboxed window with `contextIsolation: false` opens, as Figma for Linux's does. Its preload runs in its page's own world, as Electron runs it.
- 68d804f: An Electron app reads an empty clipboard after two seconds when the app that owns the copy has hung, instead of hanging with it.
- 89af2d7: The compositor finds the engine library's IO thread to raise its priority even while other threads are ending. Listing `/proc/self/task` could skip a running thread when another one ended during the listing, so the lookup now lists again until two listings agree.
- c354742: A print job's page ranges go to CUPS in order and joined where they share a page, as IPP requires. CUPS refused a job for pages typed as `5, 1-3`.
- 652c81c: An agent's copy in a browser window goes to its own clipboard, so the user's paste never gets it.
- 7ae736c: On NetworkManager, `Wifi.connection` and a network's `connected` are set once the network is joined, not while it is being joined.
- 2af23a9: Pressing the mouse on an app window that goes away at that moment no longer ends the desktop.
- 8fa0909: The engine captures each monitor at most at its refresh, and a monitor or region cast sends at most its monitors' fastest refresh, or the consumer's maximum when that is lower, instead of always the consumer's maximum. A refresh change restarts the capture at the new rate and re-paces the cast.
- 6b02071: A cast's `Buffers` pod names its memory type as a flags choice, as Mutter's and xdg-desktop-portal-wlr's do, so OBS Studio, which asks for every type it reads as one plain int, gets buffers. PipeWire matched the two plain ints only when equal, and OBS failed with "error alloc buffers: Invalid argument".
- eda66f0: OpenCode reaches its own server: an Electron app's `webRequest` listeners hear which frame each request comes from.
- ed800e6: An app that misuses the Wayland protocol no longer crashes or freezes the
  desktop.
- 44f5935: The SDK reads portal requests and writes portal answers through schemas generated from the compositor's protocol, so the two cannot disagree.
- ee8881c: On a laptop with an NVIDIA card beside the one its monitors are on, the desktop's graphics no longer crash and restart about two minutes after it starts.
- 014cd90: The shell hears a page's title, icon and description at most every 50 ms, and always the last ones. An app's window title and an extension's action are sent the same way. Descriptions and tooltips are cut to 4096 bytes.
- b204582: After an agent's `open` or `exec` with `show_to_user` fails, its next window opens on its own workspace. A `batch` says when a view it pressed in waits on a file chooser.
- 1724e63: An app no longer replaces a drag another app started, and a drop it kept never reads a later one.
- 081b56f: VS Code's extension host and shared process start under Domicile's Electron: a utility process gets Electron's `net`, and SES lets a function's own `apply` and `call` be set.
- e99c9d5: A native app that waits for its next frame without drawing one is answered once a refresh, not at once, so it no longer keeps a processor core busy.
- 014cd90: An app that makes calls faster than the compositor reads them no longer grows the engine's memory without limit; past 64 MiB waiting, its calls fail.
- 1ffe1bd: Sharing a screen on a machine with no GPU holds up the desktop far less: a 4K frame is copied in about 5 ms, not 50.
- e3387a0: The engine no longer loads Chrome's Gemini in Chrome and Contextual Tasks extensions. Each one started a background process of about 30 MiB in every browser profile whenever a page opened, and a desk has neither feature.
- f1c138f: A page's menu no longer offers "Print…" to an agent, whose print dialog took the keyboard from the user.
- 7623122: Unplugging the last physical monitor changed with `domicile configure-display` no longer stops the desktop from laying out the virtual ones left.
- e882fb6: A recording whose source fails ends with a finished file. WirePlumber 0.4 fails the stream of a window that closes.
- 014cd90: `getUserMedia()` with `chromeMediaSource: "desktop"` opens the screen picker only for an Electron app, or for a source the user picked through an extension, as in Chrome. `getDisplayMedia()` is unchanged.
- 1468755: An idle timeout of any length and a cursor of any size leave the desktop running.
- 01c3dca: A native window at a fractional scale is drawn pixel for pixel, instead of being squeezed or stretched by a pixel and blurred.
- e3cf637: While the desktop is locked, every `domicile mcp` tool but `stop_using_desktop` answers `the desktop is locked`, and `domicile open --agent` opens no address.
- fe30a38: An Electron app opens when its archive holds symlinks, or when its `main` names a script without its extension or a directory.
- bee41fa: An Electron app's `http.get` and `https.get` with `agent: false` work: Node's HTTP client makes the request's agent, which the runtime sandbox refused.
- 8444ede: Loading an unpacked extension again, as the Settings app's **Load unpacked folder** does, reloads it in every browser profile that has it.
- 2f7faac: The runtime sandbox and the security gate check `process.kill` as `native`: it signals any process the user owns, so a package now needs a grant for it. The sandbox checks every `process` member the gate hasn't cleared (`_kill`, `_debugProcess`) as `native` too, as the gate files it.
- de7ae7b: `domicile logs` and `domicile export-logs` read the journal's `domicile-miracast` and `domicile-cli` lines too.
- 7bb67b5: Apps get their own scopes again when Domicile starts from a tty login: the launcher no longer decides there is no systemd user manager when it asks before the manager has joined the session bus.
- 31c0162: A window or menu moved to another screen is told it entered the new screen before it is told it left the old one, so it is never on no screen.
- 014cd90: Electron apps that use what Node 25 and 26 removed (`buffer.SlowBuffer`, `fs.R_OK` and the like, and the `_stream_*` modules) no longer stop as they start.
- 968f8a2: Unplugging a monitor while you select an area for a screenshot no longer squeezes the picture, so the area saved is the one you selected.
- 014cd90: An Electron window with Node.js in its page can reload, go to another page and close without its page crashing.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- 4f39803: A window that draws in shared memory before the engine falls back to the CPU shows once it does, instead of staying blank until it draws again.
- 9ad1ed8: The screens light again after a GPU process crash or a console switch that logind first refused.
- 06f9b98: A page whose best icon does not load shows the next best one it links, where it showed none.
- 014cd90: A GPU process that crashes while the desktop comes back from another console no longer leaves the screens dark until the next switch.
- bf2bb87: What the engine says of an Electron app's sessions (session call results, cookie changes, preconnects, service worker changes, loaded dictionaries and GPU updates) are lines the wire's schema names, so every line the engine sends an Electron app now is. A service worker's changes come as `service_worker_running_status`, `service_worker_registration_completed` and `service_worker_console_message` rather than one `service_worker` line. electron-host checks the cookies `cookies.get` gives against the schema. The zod generator reads an `int64` integer.
- 5788eb0: A frame never begins for a vsync that has not happened yet.
- f934fff: A file dialog whose app suggests a name without a folder starts in your home folder and saves there, instead of saving nothing.
- 9e97085: A link to another host of a page's own site that no site routes, such as a pinned site's sign-in page, keeps the page in its browser profile.
- ffe9c77: A shell or config that exports `options` builds when it imports a CSS module's classes by name.
- 555d582: Clicking the shell after a page had focus leaves the focus in the shell: the page no longer takes it back a moment later, which shut a bar panel the click opened.
- 04e0e64: An Electron app's protocol handlers and `session.webRequest` listeners go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. A protocol answer the schema refuses still fails the page's request it names.
- 0f3235c: The deb, rpm and Arch packages ship the D-Bus service file that starts Miracast casting, and the Arch package ships zsh completion.
- 9091390: What an Electron app's page sends on a message port is only ever data: a page can no longer name another port in it, such as its preload's own.
- 41d7119: A window closing in the background no longer takes the keyboard from the window you are typing in.
- 3762cc4: A sandboxed process's unhandled emitter error is thrown as Bun's own again, not as "Error.isError is not a function": SES's lockdown dropped `Error.isError`, which Bun's `node:events` calls.
- 2a55d01: A TV that sends a message without end no longer fills memory.
- a58dc45: `startup.commands` run once at login. A compositor that replaces a crashed one starts again only those the crash took.
- 41d7119: An app that resizes its shared memory to nothing, or names a kind of text field this version doesn't know, no longer takes the whole desktop down.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- bb53ecb: A shortcut you hold down, such as Meta+M to dictate, no longer types its letter into a browser window or Electron app.
- a234a55: Extensions run in Electron editors built on an older VS Code, such as Antigravity, instead of hanging their extension host on Node 26.
- ed5af1b: `domicile screenshot --hide-private <file>` works without `--fit`, at the desktop's own size.
- 709bdf1: The Scanner app keeps the fronts of a stack scanned on both sides if it closes before the backs are scanned.
- 9dbdd36: When a film or call that held off both idle timeouts ends, the lock screen is drawn before the screens go dark. A shell's `idle` also follows an app lighting or darkening the screens.
- cd7e775: An iframe from another site flashes white less often as it navigates or goes away. Its renderer now stays for a second after its frame, so the images its last frame shows are there if the engine draws that frame again.
- 6f1f6ba: A tab closed while its screen share starts leaves no hidden capture running, and an app that closes a session takes its dialog down with it: the next share gets its own picker instead of being canceled.
- e9d9b7f: - Push-to-talk held as the shell reloads ends, instead of leaving your microphone open.
  - Locking the desktop, or reloading the shell, while another computer has your keyboard and mouse no longer leaves Meta or Shift held down on it.
- b9a4696: A menu entry whose `Exec` has backslashes outside quotes, as Wine writes them, starts the program it names.
- fbbd5b9: Restart an engine or compositor that froze for about 30 seconds, as after a crash.
- 3dc7a94: Casting no longer stalls the desktop while the GPU finishes a frame. A paused cast of a monitor no longer uses more memory with every frame. A window that squeezes its buffer into a few points, or stretches it over many thousands, no longer runs the compositor out of memory when it is cast or shot.
- 36cfecc: An Electron app that starts with the desktop waits for the shell's page instead of having its first window refused.
- 330a48e: A browser window gives the keyboard back to the page or Electron view that had
  it, and a view's `webContents.focus()` asks for the keyboard in that view.
- 4e2a762: The docs' steps for Nix on another distribution link the Miracast unit, so casting starts.
- ff8cb3b: Num Lock works in web pages and the desktop's own text fields when you log in to Domicile directly, so the number pad types digits.
- 6c0f9be: A media player that has its bus name but serves no player yet is left out, instead of failing the read of every player.
- 014cd90: A tray menu with an item type or toggle the SDK does not know shows it as a plain item. A layout that cannot be read shows "Menu unavailable" until the application sends one that can. Either kept the menu from opening until a reload.
- ccd93ad: What a remote desktop app copied still pastes in native windows after its
  session ends.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 9e97085: A menu an agent opens in a window you can't see, such as a dropdown on another workspace, no longer shows on your screen. Shells mark such a page `<webview unseen>`, and the engine draws none of its popups.
- c0977fe: An agent's keyboard in a page no longer keeps the screens on, so a locked desktop goes dark with one still in it.
- 0f3235c: An Electron app's `findInPage` goes on to the next match with `findNext: false`, and starts a new search with `findNext: true` or without it, as Electron does.
- bf865d6: A page that links tens of thousands of icons no longer stalls the desktop: only
  its best 32 are read.
- 1eb65f6: The Scanner app keeps a page it can't turn by its text, and scans on, instead of dropping the page and stopping.
- 014cd90: An input method always knows the text field that has focus, not the one before it.
- 767e953: `watch` hears each change from `pactl` 16, as on Ubuntu 24.04, which writes its events with no newline between them.
- 41ff4e1: Adding a broken picture to the scanner app says so, and never stops it.
- d567bfb: A page's notifications close when the compositor that showed them goes, so it hears `close` and `registration.getNotifications()` no longer gives them.
- 50417f3: `domicile mcp --http` limits how large and how slow a request may be.
- 2712268: An agent's `screenshot` blacks out all a `data-domicile-private` mark draws,
  its descendants, shadows and outlines included, so a private tab's profile dot
  no longer peeks out, and no longer blacks out a mark that isn't drawn, such as
  a tooltip mounted unseen in the corner.
- 0f3235c: `domicile-open-url`, the desktop's `BROWSER`, says why and exits with an error when the desktop refuses an address, instead of exiting 0.
- 0f3235c: On Node, Electron apps read clipboard images over 1 MiB, their WebSockets hand over binary messages as Buffers by default, and `net.fetch` takes a `URL`.
- aaea8da: A `<select>` an agent opens in a browser window no longer grabs the user's pointer and keyboard: the user's next click goes where they clicked, instead of only closing the agent's list and focusing its window, and the agent's list stays open for it.
- b7e79a5: An Electron preload's `webFrame.executeJavaScript` runs its script at once, as Electron does, so what the preload awaits runs before the page's own scripts. Vesktop needs that to load Vencord.
- bf8ced3: An agent's `browser_click` on a date or time field clicks its first part, so a whole date typed next fills the field. `browser_type` into one starts there too.
- 60a37d2: The volume panel's level meters work again after the sound server restarts, without opening the panel again.
- 9ad1ed8: Removing a browser profile from the config closes its windows, extension popups and private pages instead of crashing the desktop, and its private browsing data goes at once.
- 014cd90: The desktop starts up to a second sooner on machines whose graphics driver keeps a thread of its own, such as AMD's. The GPU process waited that second for the thread to leave.
- 62edc3c: An Electron app's page can no longer stop an engine built with checks by loading from a server whose cookies, certificate names, download headers or status text aren't UTF-8. Neither can the app with a mouse wheel in `webContents.sendInputEvent`, `session.clearStorageData` for a URL without an origin, or `session.clearData` for more than ten.
- da16bdb: Two launches of an Electron app at the same moment leave one running, rather than two on the same data, and the one that stays hears of the other.
- c0977fe: A download, or a link for another app, that opens in a new window no longer gets lost, and leaves no empty window behind.
- 0ee948b: Base64, percent-encoding and PNG encoding come from the `base64`, `percent-encoding` and `png` crates instead of hand-written copies. Screenshots and icons are now compressed PNGs, so they are smaller on the wire.
- 734a8bd: An agent on the web that connects the moment a desk reaches the relay is no longer hung up on.
- c66265c: `domicile logs` at `debug` shows Domicile's own debug lines, not every Chromium file's, and `domicile screenshot` run by a binding no longer logs that it copied the screenshot.
- 51f4b71: A page loads when its Electron app sets a response header written over several lines, and an app's download with a relative save path is saved in the app's working directory. Both used to wait forever.
- ed38eaf: Filling in a login works in Qt apps with no agent connected, and one element an app can't describe no longer hides its form.
- 4001d1c: Native windows get a scroll as it arrives, instead of once a frame of the shell's page.
- 0f3235c: An engine or compositor that exits or stalls while replacing one that crashed is stopped and replaced in turn, under the part still running. Its exit no longer fails every later attempt, which ended the whole desktop.
- 0ad340d: A tab an extension opens with `tabs.create` opens in its profile's own storage, not the focused app's partition, so its content scripts run there.
- 8fa0909: A headless desk's injected pointer lands where the display layout puts it, so a click reaches the right screen when a profile places or scales virtual monitors.
- f40516b: A temporary change to one monitor's settings ends when the config is edited around it, instead of moving to another monitor. The launcher finds a file again after an editor saves it, and leaves out apps meant only for another desktop. After you copy a file, the clipboard history no longer shows the copy before it as the current one. An installed web app that starts at its site's root opens there.
- b1d0b75: An Electron app's helper processes end when the app's main process is killed or crashes. VSCodium's extension host stayed behind, using most of a processor core and over a gigabyte of memory.
- 6c0f9be: A sound server watch stopped as it starts ends its `pactl subscribe`.
- d0d5be3: Every process the compositor starts leads its own session with no controlling terminal, so one prompting on the desktop's tty, as `git` does for a password, can no longer stop the compositor.
- 002619d: The memory a cast or a software-drawn window is written into is sealed at its size, as PipeWire seals its own.
- ddcde43: A subsurface or popup that changes size is shown at its new size once its parent embeds it there. Its last frame went up at the old box and stayed stretched or squeezed into the new one until the client committed again.
- b1fa9e3: Dragging out of a native window with a finger drops nothing when the touch is
  canceled, as when the screen locks or a finger lands on another window.
- ba69af4: A compositor from Nix locks only where Nix's PAM can check a password. `distro/tmpfiles-nix.conf` lets it on a distribution other than NixOS.
- fa7f7a0: A window that draws in shared memory no longer tears, or shows its popups a frame apart from its content, after the engine stalls for half a second. The compositor no longer takes back its copy of a window's frame while the engine may still be drawing it.
- e9f60a5: An app that keeps sign-ins in your keyring, such as one started with `--password-store=gnome-libsecret`, asks you to make a keyring when you have none, instead of forgetting them at every start.
- ea02d7a: An Electron app's `executeJavaScript` no longer fails when the script gives `undefined`, as one that only sets something does.
- 5881abf: Agents on the web keep reaching the desk: its certificate works until it expires and is renewed with a third of its life left, Try again redials the relay, a relay that doesn't answer is given up on, broken connections close, an agent signed out stays signed out, and the relay recovers by itself from connections it can't accept or pass on.
- 06f2ab3: Odd print settings and broken printer answers no longer end the print dialog.
- c354742: `domicile install-app` takes a blank `name` or `start_url` in a site's manifest as none: the app goes by its `short_name`, or is refused, instead of being installed with no name in the launcher.
- aaea8da: A window drawn in shared memory reaches the screen only once the compositor's
  copy of it is done, and its buffer goes back for the next copy only once the
  screen was drawn from it, so it never shows parts of two frames at once.
- 014cd90: An Electron app that streams a file or video to its page through its own protocol sends it as fast as the page reads it, and stops when the page leaves. It used to send everything at once, which the engine kept in memory, and went on after the page left.
- 67541c4: The runtime sandbox counts a program started with no `env` of its own, and every `Bun.$` command, as reading every variable (`env {}`): pass the child an explicit `env`.
- 1aa43b9: Pages animate at the display's full refresh rate on a GPU without vblank interrupts, such as virtio-gpu or simpledrm.
- c5808f6: An Electron window with Node.js in its page no longer crashes as its code runs `eval()` or `new Function()` inside a `node:vm` context, and WebAssembly compiles there too.
- 9ad1ed8: A page that changes scale across monitors of different densities no longer crashes.
- 014cd90: An image, a link or text dragged from a page drops into native windows, such as ChatGPT's own app.
- 3e610c0: The MCP server's `batch` tool runs up to 20 tool calls in order in one call, stopping at the first that fails, and reads each window its steps acted on once at the end.
- 05717e7: When an app clears the clipboard, browser windows stop pasting what was on it, and its copy can be picked from the clipboard history again.
- 014cd90: Touch works in a page after dragging something out of it with a finger.
- 7534f1c: Only the desktop's own shell can start a cast to a Miracast TV, so the TV is always one you picked there. Another program asking the service directly is refused.
- c1b2a01: Extensions run in Microsoft's builds of VS Code 1.100 to 1.109, whose release build mangles the names of its private members, instead of hanging their extension host.
- dfd68de: The icon theme, windows' and menus' icons and Miracast TVs are read again when the desktop unlocks. A page loaded while locked kept `hicolor` icons and listed no TVs until a reload, and a TV list that changed while locked stayed empty.
  
  `watchAcrossLocks` is in `@domicile-desktop/sdk/desktop/session`; `@domicile-desktop/system-network/across-locks` still exports it. `followIconTheme` and `miracastCast` also take the desktop's `session`.
- f9449f1: A keybinding fires from every key that types its keysym, not only the lowest one, so `XF86AudioPlay` also answers a headset's play button, such as AirPods'. `shell_config`'s `keys` maps each keysym to every key it is on, lowest first.
- 86fe929: Several virtual monitors going away at once no longer crashes the compositor.
- d87130f: A page that captures a zoomed browser window reads its real zoom from `CaptureController.zoomLevel`, not 100.
- 2bbf3ad: The engine is built on Chromium 162.0.8242.0.
- 6c0f9be: A read of the network that throws, such as one taken as iwd adds a network, is logged and the watch goes on; it stopped until the panel was opened again. Changes heard during a read cause one more read, not one each, so the Wi-Fi panel keeps up with a scan.
- 0e5adfc: The latency run counts a commit whose buffer the engine had not imported yet as the key's answer once its frame goes up. Before, the probe pixel changed with no commit in the round, and `guard-latency` dropped the round as moved before the answer.
- 35adf61: An app starts in the folder its desktop entry's `Path=` names, so Wine programs and games that keep their files there find them.
- e979830: A full disk or a crash no longer cuts short what's saved of remembered agents, remote desktop grants, apps that start at login and apps' own URL schemes, and a file the disk fails to give no longer signs every web agent out or changes the desk's web address.
- 014cd90: After the compositor restarts, a click on a notification no longer reaches a site or app whose own notification is gone.
- b5e9ec4: `domicile.files.write` keeps a symlink and the file's permissions, instead of replacing the link with a file others can read.
- c0977fe: A Google Cast TV that extends the desktop shows the pointer. The engine captures the TV's own window, which hears no mouse events, so it now draws the desk's pointer into the cast, and keeps it there while it is still.
- 6aff2e6: Clicking while you compose Japanese, Chinese or Korean no longer types the same text again.
- 67885e3: The runtime sandbox no longer counts a proxy variable a child inherits unchanged from the host's own environment as reaching any address: the proxy the user set, which the host already uses, adds no reach when it's passed through. An Electron app's utility process (as VSCodium starts one) no longer dies when `HTTPS_PROXY` is set. A proxy the host doesn't hold, a changed value, or one carried in the variable's key is still counted.
- d340890: A config module that exports `shell`, which was ignored, is refused with an error that says to export `Shell`.
- 014cd90: "Page isn't responding" goes away when you navigate away from the page or its process ends.
- a5005a9: Claude Desktop 20 opens on its first run, without a restart of the desktop.
- d1cd0a1: A chord bound to no action, such as `nightLight` in place of `nightLight()`, is logged and left out, and `domicile send-shell` and `domicile list-bindings` keep working. `runManganese` logs an option it doesn't have.
- 014cd90: Unplugging or resizing a monitor less dense than another no longer restarts the desktop.
- 014cd90: A shell focusing one browser window, then another, keeps focus on the second. The engine no longer tells the shell back about the first, late.
- 9ad1ed8: A virtual machine's pointer that is unplugged while a button is held lets go of it.
- 014cd90: A page's favicon that is not a web address is read at up to 128 pixels a side.
- 7ae736c: The Bluetooth panel no longer says "Couldn't pair" about a device that paired and then couldn't connect, or that something failed about one that is connected.
- 014cd90: `domicile accessibility` and the `app_snapshot` MCP tool hide what's typed in GTK 4 and Qt password fields.
- abaae39: The engine reads the compositor's lines with a reader generated from the compositor's protocol, so the two cannot disagree on a line's shape. A malformed line is now dropped whole and logged, where one bad entry in a list used to be skipped quietly.
- 9dbdd36: Saving a keyboard layout xkb does not know keeps the keymaps the desktop had, instead of crashing the compositor and closing every window.
- 9dbdd36: A laptop panel turned off with `domicile configure-display eDP-1 disable` or `domicile sleep-displays eDP-1` lights again when it is the only monitor left: at once after `disable`, and on the next input after `sleep-displays`.
- 41d7119: A large copy an app is slow to hand over no longer replaces something you copied after it.
- afdb44a: `useRequests` follows the last request of a key: an earlier one no longer ends its progress or leaves a refusal after it succeeds.
- 9ad1ed8: A window that draws faster than the screen no longer keeps stale pixels where a skipped frame changed it.
- 50f65b8: The cast of a browser window ends when the window closes, as a native window's does.
- eabad4e: An agent's name in the desktop's question is at most 40 characters and holds no line breaks or text direction characters.
- 3e5a295: An Electron app's session calls (cookies, storage, caches, the user agent, DNS and shared dictionaries) go to the engine as lines the wire's schema names, read with the generated reader, and electron-host's type for them is generated. The C++ wire generator reads and writes a tagged union flattened into a line, as a session call's `method` is.
- 9c0d8ea: An Electron window's page reaches servers on this machine and its network without Local Network Access, as in Electron, so Stremio Enhanced plays.
- a2b799c: Clicking or typing in any window an agent was using takes it over with "Give back", even one the agent only read or acted on by ref. Until it's given back, the agent waits, and is told to read the window again before acting on it.
- 9e1a1df: A checked engine keeps running when a page's `<select>` list closes.
- bf7d42e: The control socket's requests, responses and client move out of `domicile-launch` into a crate of their own, `domicile-control`, so the programs that ask a running desktop no longer depend on the code that answers it.
- 9ad1ed8: A `<webview>` that is moved, removed or given a new page while a menu, setting or question about its old page is open throws or rejects with `InvalidStateError` instead of ending the desktop or never answering, and keeps its page through `moveBefore()`.
- abb2cf1: A mistake in the config no longer stops the desktop from coming back after a crash. It comes back on the last config that loaded.
- 3de1af4: What an Electron app's page sends as it leaves comes from that page. `senderFrame` named the page that replaced it, so an app that checks who sent a message trusted the wrong site.
- 737071c: Bluetooth and the network no longer show what a service that crashed last said, and are read again, with the battery and the light sensor, once it is back. Wi-Fi shows once NetworkManager or iwd starts, however late. `matchService` hears a D-Bus service's signals, and it stopping and starting.
- b1d6ba3: More of Electron works in apps: the zoom, developer tools, spelling and About menu roles in any case, `loadFile`'s options, `loadURL`'s user agent, a window's `title` property, `setSSLConfig`, an app given as its own directory, and more kinds of PNG. An app told to stop with SIGTERM, SIGINT or SIGHUP quits, closing its windows first.
- f26417e: The log says once per window, not once per frame, that the engine refused it.
- 41d7119: A window that changes its color space no longer leaves its old buffers imported in the GPU process.
- 2af23a9: Extensions no longer see Electron apps' downloads or navigate an app's window, and `tabs.create` answers when the site opens in another browser profile. An agent can read a page whose text ends in half an emoji.
- d5824be: The PDF viewer no longer shows "Save to Google Drive", which needs a Chrome tab: pressing it crashed the engine and closed every browser window.
- f6e9e4b: A window no longer enters a `wl_output` whose monitor is gone when its app binds it late, which crashed mpv.
- bafc166: With an input method such as fcitx5 running, the first Enter you press in an app you just opened from the launcher works.
- 014cd90: A page that changes site as its window moves to another monitor, or as the shell reloads, no longer ends the desktop.
- f9c3269: The runtime sandbox refuses an `EventSource`: it follows redirects itself, so checking its address wouldn't limit where it connects. It was charged only `eval`. `fetch` can stream instead.
- 1df1e0c: A release run again after a stopped upload lists the new version in the pacman repository, and a package that could not be copied stops it. `distro/binaries.sh` and `dev-shell` use the programs they just built when Cargo's configuration names another target directory, and `dev-shell` told to stop during its build starts no desktop.
- 9ad1ed8: An extension you uninstall and install again starts off in each profile until you say where to turn it on.
- 9ad1ed8: An Electron app keeps running when a message holds half an emoji or its preload's `loaded` listener throws, its preload runs on plain `http:` pages, and what its `protocol.handle` streams reaches the page intact.
- 6067131: The build writes the sandbox's runtime as JavaScript for Node, so each Electron host process skips Node's TypeScript stripper (about 11 MiB).
- 4a60ec6: The monitor name shown as an example has a made-up serial number.
- 8731989: `browser_type` with no `ref` fills in the date or time field that has focus, in the page or in a frame of its site. It answered `typed` and left the field empty.
- 190abc2: A two-finger scroll on a tty moves a page, and flicks it, as far and as fast as Chrome on Wayland.
- 1120c8f: Obsidian opens instead of showing an empty window: an Electron page with Node can add to its `electron` module, as it can in Electron.
- ce01de3: A filter list's `!#include` lists are fetched and read in its place, and its
  `!#if` branches that don't hold for Domicile are dropped, so all of uBlock
  Origin's `filters.txt` applies, not about a quarter of it.
- 3768ae7: The desktop no longer freezes behind a page that is slow to read, or that itself waits on the desktop, when an app holds off idle, the keyboard layout changes or the on-screen keyboard's text field does. The thread that writes to pages now tells them.
- 9e97085: A finished download leaves the desk's downloads as soon as its file is moved or deleted, not once the browser is idle.
- 6f329a1: Every press on a link for an application, such as `mailto:`, opens it. Only a page's first one did, until the user pressed something of the shell's.
- c0977fe: Plugging in or unplugging a monitor no longer logs pages as stuck while the monitor changes. A page over its tile memory limit says so once, with the limit, instead of every frame.
- c250180: `domicile` commands no longer wait for a shell that is loading. A shell loaded while the first one is still building stays, instead of being replaced once the build ends.
- e468fdb: A page that shares an Electron app's window it picked shares the window with its views, as the desktop casts it, rather than its page alone as a tab.
- 41d7119: A screen recorder that makes a new buffer for each frame no longer grows the compositor's memory, or is sent a frame in a buffer it destroyed. One that asks for frames and never copies them no longer keeps its recording open.
- 014cd90: `domicile key --window` and `domicile type --window` type once the window has the keyboard, not in the window it was in before.
- 517bbe2: Electron apps that set `Buffer.poolSize`, such as VSCodium, open again under the sandbox.
- 014cd90: An Electron app that hangs no longer fills the desktop's memory with its pages' events: the engine closes its connection, which ends the app, once more than 1 GiB waits for it, and logs why.
- 5c278da: A client that draws in shared memory faster than its frames can be copied, such as `mpv --vo=wlshm` in a huge window with no GPU, no longer uses all memory. The compositor copies only each window's newest frame and gives the other buffers back at once.
- 34cb77e: Agents' browser tools wait for pages to load: `open` answers once its page
  loads, with the window's id and title, and `browser_navigate`,
  `browser_snapshot` and the read after an act, in a `batch` too, wait for the
  page. `close_window` and `domicile close-window` close browser windows,
  `browser_type` fills date and time fields, and `browser_snapshot` reads on past
  its 1,500-element cut with `from`, or one part with `ref`. The engine's
  `devtools` adds `Domicile.loading` and `Domicile.close`.
- 8de878a: Code reaches the page's globals by name instead of handing them around: a
  logger calls the console, the shell reads its pixel ratio and the history
  app listens for focus on the window directly, and an Electron app's
  `app.commandLine` reads the command line it was given. Nothing changes in
  what is shown or read. A read of a member Electron's typings don't list,
  on an object an Electron app gets, no longer logs a warning.
- 0f3235c: The user's clicks and keys in a window they already took from an agent no longer stop the agent's input elsewhere, and a window an agent starts takes the agent's keyboard out of the browser page it was typing in.
- 00a65e7: A copied PNG that claims a huge size no longer crashes the desktop. Its clipboard row has no thumbnail, and it still pastes.
- 0d63588: GTK apps start with the desktop's icon theme, font and other settings, not only when one changes. A sandboxed editor can save the file it opened. A document printed on another paper size is laid out for that paper. A file dialog that asks for text files also shows Markdown, JSON and code. An agent you stopped or refused stays out until you tell it to ask again.
- 8fa0909: A page an agent typed in is the extensions' active tab as soon as you click into it, so Bitwarden offers its logins there too.
- 821aa9e: An Electron app may build its windows as a class of its own on `BrowserWindow`, as Aonsoku does: the runtime sandbox refused the host's own setup of them.
- 014cd90: Browser and app windows say which renderer process their page is in: `pid` on each of `domicile.browser.windows`, and `PID` in `domicile list-windows`.
- 842dd3e: Dialogs, screen casts, remote desktop and input capture sessions, and global shortcuts end when the portal frontend leaves the bus, as inhibitors do, instead of staying up with nothing left to close them. An application that watches the session hears its state at once, not only on the next change. One that closes a print or account request while the desk looks up printers or the user gets no dialog, and the shortcut review goes when its application's session closes. A printer that does not describe itself no longer hides every other one.
- 799cd30: Claude Desktop 19.56994 opens: the sandbox knows an app's files that the app loads with its own loader. An app that hides its own output still says in the log why it didn't open.
- ea993ae: A video or sound file an Electron app opens in a window no longer sends
  `did-fail-load` for a page that plays.
- 5b66946: The compositor keeps when the desktop was last used in one place of its own, apart from the connected shells. Nothing changes in how idle time is reported.
- 14e72d7: A native window at a fractional scale is drawn at the size its app draws at, wherever it is on the page, instead of being stretched by a pixel and blurred.
- 82d580e: A radio group in an Electron app's menu holds every radio between two separators, as in Electron, also with other items among them. Such a group showed two radios checked.
- 089b085: Each browser profile has `protections`, all on unless the config turns one off: it blocks third-party cookies, sends Global Privacy Control, and hides the local IP address from WebRTC. Settings › Privacy switches them per profile.
- b977b8a: A `domicile send-shell` command that a shell's `onCommand` throws on fails with the reason, and the shell hears the next one. One throw ended them all.
- f2142ac: An extension that calls `chrome.tabs.remove([])` gets its answer. The call never settled.
- 014cd90: When the compositor restarts, an agent's held keys, buttons and clipboard in browser windows end with it.
- 83efebb: Adaptive sync stays on after the computer sleeps while you are on another console.
- 8c1f8b5: Searchable PDFs hold Hebrew, Arabic and other right-to-left words the right way round, and text on pages with several ink colors stays in place. A PDF page too large to draw is refused instead of added as a single dot, and a full disk while scanning is reported as one.
- d8e9843: The engine is built on Chromium 161.0.8206.0.
- 33cc054: A window shared by itself draws at most 60 times a second while every screen is off, instead of as fast as it can.
- 8fa0909: Agents run JavaScript in the pages they reach: `domicile devtools` sends
  `Runtime.evaluate`, and `domicile mcp` has a `browser_eval` tool. With only
  some windows, an agent reaches only those; with the whole desktop, any page
  and the shell's own.
- 95878f9: Electron apps:
  
  - A window opened by a page's `window.open` has `webContents.opener`, the opening window's main frame, until that window closes. A noopener window, a link's, a middle click's and a window the app made have `null`, as in Electron.
  - `session.setPermissionCheckHandler` works: a page's permission checks (`navigator.permissions.query`, `Notification.permission`, device labels) read the handler's answers. The engine can't wait for the app, so it answers from the handler's last answer for the page's origins, and a changed answer is seen one check late.
- 42cb417: Installing with Nix takes about 40 MiB less space: Domicile's programs are in its package alone.
- 2297407: Screen recordings and casts to GStreamer work on Ubuntu 24.04, whose PipeWire takes no fewer than 8 buffers. A recording without sound is as long as it ran when what it shows is still.
- 645cd4c: An agent's `focus_window` takes a native or browser window by its `list-windows` id, and `browser_click` gives the clicked window the agent's keyboard.
- 56128a4: An app that clears what it copied after you moved to another window, as a password manager does after a while, leaves the clipboard empty. Its copy came back at the next paste.
- d1cd0a1: `mount` throws what its component throws while first drawn, so `domicile load-shell` prints it and goes back to the shell before.
- 8834d78: A shell can import Sass and Less again, with `sass-embedded` or `less` in its project. Stylus and the `sass` package don't work, and an error says what to use.
- bdc56fa: A network drive or sshfs folder you unmount and mount again is back in the launcher's file search.
- 89d3b02: An extension hears a window it opened open and close once, not twice.
- e3cf637: `domicile agent` says why the desktop could not ask the user, such as that it is locked, instead of that it doesn't serve its control socket.
- 7086c36: The runtime sandbox reports a package setting `Buffer.poolSize`, which every package shares, as `patchesShared`.
- 014cd90: A browser window never opens the shell's own page, whatever app it was opened for.
- 4c7511d: Webviews, such as an extension's page or a Markdown preview, open in editors built on an older VS Code.
- afb40ed: Settings shows a config edited while the desktop was locked once it unlocks. Its next change wrote the older config over the edit.
- c9c4826: A page you click into is the extensions' active tab before its own focus handlers run, so a password manager such as Bitwarden offers its logins as soon as you click a login field.
- 33ff97a: Screenshots and screen casts of a browser window on another workspace work. Manganese lays a captured window on a workspace no screen shows out under the wallpaper, as it lays a captured tab out under the tab in front of it, so its page keeps drawing. An agent's `devtools` `Page.captureScreenshot` lists its window as captured until it answers, in place of being refused for a window nobody draws, and the MCP server's `browser_screenshot` takes a window on another workspace.
- 1db9fa0: `domicile inhibit-idle` ends its command with SIGTERM when it's killed, instead of leaving the command running.
- b15a0ab: An InputCapture client, such as Input Leap or Deskflow, gets the letters typed while it holds the input. They went to the focused window instead, because the engine sends the modifiers with their presses.
- 0a52942: A screen reader names the panel of days and sites that History opens in a
  narrow window.
- 6cd6d5c: A folder in `XDG_DATA_DIRS` the user may not read is skipped, so files still open.
- f1c2b2d: An installed extension takes each key its manifest suggests that is free at its next start, such as Bitwarden's Ctrl+Shift+L, unless the person cleared it.
- 0a73341: `chrome.windows.remove` closes a private window of an extension allowed there. `chrome.action.openPopup` with no window goes by the private page the user is in.
- 014cd90: An extension you uninstall and install again starts off in your private profile too, even if no private window was open meanwhile. It kept its old switch there.
- d836884: Picking an address from the suggestions of an email field that takes several adds it, instead of replacing the ones there.
- bf7d42e: Remote desktop grants, remembered agents, saved wallpapers, `user-dirs.dirs`,
  app types and defaults are found the same way everywhere: a relative or empty
  `XDG_*_HOME`, or a relative entry of `XDG_DATA_DIRS` or `XDG_CONFIG_DIRS`, is
  ignored, as the spec says, instead of being read against whatever directory
  the desktop started in.
- efb83c7: A screenshot that couldn't be saved, on a full disk say, tells you so in a notification, and leaves no empty file.
- 75e8028: The engine's names for what a `<webview>` reports and takes (security levels,
  crash reasons, page failures, file chooser modes, context menu actions,
  permissions, prompts, pickers, sign-in steps, dialogs and more) are generated
  from the SDK's lists, so the two can no longer disagree.
- 9d4e633: `domicile mcp --relay` and `--http` log each tool call's time, and which client called, only at `domicile set-log-level debug agents`.
- 5d0a9c1: An install takes about 160 MiB less space: it leaves out Panda, esbuild and the types and icon builds that nothing reads.
- 1d9313e: Filling in a login finds the fields of Flatpak apps, and `domicile accessibility` reads their windows. A Flatpak app is on the accessibility bus by its sandbox's proxy, so its window is matched by the running sandbox both are in.
- 2af23a9: A native window's keys carry the modifiers held and Caps Lock as the page saw them, so one pressed before the window had the keyboard still counts. A key typed after the page moves the keyboard twice goes to the last window it asked for.
- ce475e8: The clipboard history gives the shell a copied web address whole, up to 16,384 characters, so opening the one on the clipboard no longer cuts it at 480.
- cac646a: Logging back in right after logging out no longer leaves the desktop without file dialogs, screen sharing and the apps you start at login.
- e9f60a5: Unplugging the microphone or losing the headset while recording the screen no longer ends the recording. The rest records without it.
- 5464453: `domicile` commands, `domicile mcp` among them, find the only desktop running
  when `XDG_RUNTIME_DIR` is unset too, in the user's `/run/user/<uid>`, as Codex
  starts its servers.
- ff69181: The runtime sandbox refuses what a package's policy doesn't grant: the use throws, and a variable not granted reads as unset. `DOMICILE_SANDBOX_REPORT_ONLY=1` only reports instead.
- 05b7917: An Electron app's `webContents.setZoomLevel` and `setZoomFactor` zoom its page,
  `WebContentsView.setBackgroundColor` colors its page's background, and a
  frame's `origin` is the one the engine committed, `file://` for a file.
- d769e3e: An app that opens two windows on one surface no longer ends the desktop.
- 7bc59c3: A shell's error with a stack trace, or any `console` message over several lines, reaches the journal and `domicile logs`, as one entry. It was dropped as a page's.
- 4772acf: Installing with Nix takes about 180 MiB less space: the package brings only the GStreamer plugins that casting and recording use.
- 2af23a9: An extension's `tabs.captureVisibleTab` fails when the page closes first, instead of never answering. Filling an app's login no longer looks up its made-up address on the network.
- 18ee90e: The launcher's file index reaches the launcher at least once a second while the home keeps changing. It waited for a quarter second without any change in a watched directory, so steady activity, such as an app rewriting a dotfile, held new files back.
- 842dd3e: The desktop portals follow the xdg-desktop-portal spec where they had drifted. Each says its `version`, so remote desktop apps can share the clipboard, apps can reconfigure their global shortcuts, and notifications keep marked-up bodies and icon files. InputCapture takes barriers on the right and bottom edges at the spec's coordinates, and leaves the release of a key held since before the capture to the desk. A print job prepared by the app no longer has its page range applied twice, and a long title no longer fails it. File dialogs keep `*.*` filters, start a choice at its first option when the app names none, and save names that are not UTF-8. A wallpaper is set even when the last copy is gone, and an account with no picture shares none.
- 9d85065: The compositor reports a copy of a window's frame that viz keeps only once viz has taken a newer frame and still holds it past the deadline, and reads the engine's pending events before judging any hold late. Before, a machine under load logged "viz kept a copy of this window's frame past the deadline" for frames viz had not yet replaced on screen, and a compositor that fell behind could take back client buffers viz had already released.
- 014cd90: A shell may move an `<app>` out of its page while it answers `domicile-focus-requested`. The press is dropped.
- 014cd90: A double click on an Electron app's message box answers that box alone. A box lists an `id`, which `browser.answerMessageBox` takes as its last argument.
- 2af23a9: A process's `exited` and a watch's `ended` settle after the shell cancels their stream. They stayed pending, and an uncaught error was logged.
- 93a6ece: A screen reader hears what dictation is doing. The launcher's list of results has a name, and the page picker's Widen button is named by its word.
- 00a65e7: A notification no longer freezes or crashes the desktop. One whose picture is on a network mount that is gone is shown without it after a second, and one that names the id of a portal's notification gets its own instead of replacing it. A picture named by a `file://` address with escaped characters is drawn.
- 2af23a9: Browser windows stay open when the session bus restarts, and their notifications go on.
- 57f46ee: `watchNetwork` looks again when NetworkManager, iwd or wpa_supplicant starts. With none running yet, as at login, it waited for NetworkManager only.
- 4cb154b: In an Electron app, only a document of `file:` origin, or any in a window without
  `webSecurity`, gets a loader for `file:`, as in Electron.
- 0802119: Sandboxed apps start faster: a compartment makes each host global the first time its code uses it.
- f9d3f9f: VS Code's ES module extensions (its built-in GitHub one) activate under Domicile's Electron: an import of a package Bun can't find, such as `vscode`, goes where the app's `module.registerHooks` resolve hook answers.
- e4f75d5: The runtime sandbox checks `os.setPriority` as `native`: it lowers any process the user owns. A getter or setter a package defines on a checked built-in is called on the checked object, never the raw one.
- b204582: Ctrl-C in `domicile dev` while the engine restarts waits for it, and goes back to the shell it replaced. The password prompt on a console checks with the config the lock screen used, whatever the file says since. `--help` after a value shows help in `trace`, `screenshot --fit` and `open`. A config with a syntax mistake is named when `domicile` starts with no shell given.
- 26a7905: On openSUSE, installing Domicile also recommends what casting, reading a scan's text and importing PDFs need. It named Fedora's packages, one of which is a game there.
- 2af23a9: A `console` message of several lines is one line of the engine's log, and one entry in the journal. Only the shell's messages are logged as `domicile-shell`.
- c900a85: `dialog.showMessageBoxSync` and `showErrorBox` show their box and wait for it, instead of throwing. Apps whose pages use Node.js, such as Joplin and Teams for Linux, run, and an app's main gets `electron` under each of its names. A window with `webviewTag` has `<webview>`, which Zulip and Wire show their pages in.
- 564c964: Settings:
  
  - A change on Profiles or Privacy writes only what it changes, so scriptlets a config turned off stay off, and the default filter lists stay the desktop's.
  - A temporary change to the pointer theme of one mode is marked on its row, with **Reset**.
  - Appearance leaves the pointer's temporary changes to Touchpad & mouse.
  - The code editor shows the file's new text after an edit that was undone.
  - A monitor plugged in while Displays is open is in the next new profile.
- 4e1421e: Settings lists the pointer themes in the folders `XCURSOR_PATH` names, which the desktop already drew the pointer from.
- f82f3ae: A tray menu entry that shows an app's window, such as "Show Slack", reaches the app only after it holds its activation token.
- f02ad88: The desktop doesn't blank or lock on its own while an agent is using it.
- afb40ed: An app that sets the wallpaper on both the desktop and the lock screen can set another. The second one failed, and left the shell a picture that was gone.
- be671b8: The engine reads `domicile`'s commands and writes its replies with code generated from the command socket's schema, which domicile-launch derives from its own types. A refusal for a malformed command names the field that is wrong.
- 205fac7: An installed Domicile builds a shell that has a `vite.config`, and `domicile dev` serves one, with the runtime sandbox on.
- 15bffdd: A desktop with no native window open uses about 15 MB less memory: the compositor loads the graphics driver when an app's window or a screen capture first needs it.
- 707a2ca: `chrome.tabs.onUpdated` reports `favIconUrl` and `audible`.
- ac992c6: The flake trusts only the key Domicile's Nix cache signs with now.
- 8c88950: An agent's keys in a browser window type what the desk's keymap says, so its text shows up on a nested desk too.
- b169033: An Electron app reads the clipboard with wl-clipboard 2.2.0 and later: a type the copy doesn't hold gives an empty image, string or buffer instead of an error. Text read as a `ClipboardItem` or with `readBuffer` gets no newline added.
- fe30a38: An Electron app opened twice while it starts for the first time keeps all its files. Its extracted copies under `~/.cache/domicile/electron` are deleted once it hasn't started from them for 30 days, such as those of versions since updated.
- 014cd90: Browser extensions don't see or reach Electron apps' windows, as on Electron.
- 1d11955: In the runtime sandbox, an async `fs` call on a missing file answers with the error instead of throwing it, and an array made of a host's array with `map` or `filter` is the package's own. `domicile dev` serves React and Vue shells again.
- 5881abf: The relay and the desktop limit the connections, and the agents that never sign in, that they hold for agents on the web. An agent's session is only its own, a request that is too large is told so, and Settings lists an agent only while it is signed in.
- 8c1f8b5: The Scanner app scans through a scanner that has only a feeder, both sides too, and scans a feeder's whole length the first time. Stop pulls in no more sheets, Find edges works on a paper size or a custom area, a typed area stays on the glass, choosing a preset or Reset puts back the scanner's own options you gave a value, and scanning works again after the scanner's driver crashes.
- a389e6d: Shells and configs can import `Mode` for the bar, and the battery, Bluetooth, media and network libraries, as the docs say.
- 3f0ef8f: Turning a page in the Scanner app while it is being cropped or split is no longer undone.
- 412f766: Bytes an Electron app's page sends over IPC are alone in their ArrayBuffer, as in Electron. An app that reads or saves `bytes.buffer` gets those bytes, rather than a larger buffer with other data in it.
- 10b9bc9: A site's "Sign in with" step takes no account for its first half second, as the site's other questions do.
- d529513: The MCP server's browser tools hold modifier keys and press chords: `browser_click`, `browser_drag` and `browser_scroll` take `modifiers` (`alt`, `ctrl`, `meta`, `shift`), `browser_key` presses letters, digits and chords such as Ctrl+A, and `browser_click` triple-clicks and honors `button` and `count` by ref.
- 96b06ae: The desktop's error log no longer fills with a shell's ResizeObserver loops and `[object Object]`, and Electron apps follow logind on the system bus. `easeHeight` starts easing as a popup's content changes, before layout, rather than resizing it while a ResizeObserver answers; the SDK's `logger` writes objects as JSON and errors as their stacks; electron-host waits on the bus with `GetId`, which the system bus's policy allows, not `Peer.Ping`.
- 40359a6: `shellBuild` leaves a stylesheet imported with `?url` in a file of its own, instead of applying it from the start and deleting the file its address names.
- a600e5f: Escape takes the shell's page out of fullscreen.
- d1cd0a1: A JavaScript shell that imports a missing file says which one.
- 55763ff: Search in Settings finds every setting, such as Print, Play sound and Remove tracking from links.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 2c30c03: A laptop with an NVIDIA card beside its Intel or AMD one draws the desktop on the card its monitors are on, instead of on the CPU with blank app windows.
- 014cd90: A cast or recording of a browser window goes on when its page goes to another site, and one of a monitor goes on when the monitor wakes or is plugged back in. Both froze on their last picture.
- dace3d0: Dragging out of a native window to a screen edge shared with another computer
  drops nothing on the window there.
- 8c1f8b5: Letting go after a pause in a long dictation adds no words nobody said, and a microphone that goes away leaves what was said before it did.
- 851be50: An Electron app's hidden menu items keep their shortcuts, as in Electron: `appMenuShortcuts` from `@domicile-desktop/sdk/app-menu-shortcuts` reads them for `acceleratedBy`. `CmdOrCtrl+Plus` matches Ctrl+Shift+= on a US keyboard, and an accelerator such as `CmdOrCtrl+?` works and shows its keys.
- ad13420: An extension's options pages, popup windows and side panels close when it is switched off, removed or reloaded.
- 60ce9db: Code a package evaluates (`eval`, `Function`, a compartment it makes) is named as the package's own in a stack, so a `//# sourceURL` can no longer pass its uses off as another module's or a file outside the graph.
- 37c5c95: A compositor restarted right after a crash waits for the engine to listen on its broker socket again, instead of sometimes failing to start because it dialed first.
- 8b9856a: What an Electron app answers through `registerStringProtocol`, `registerBufferProtocol`, `registerStreamProtocol` and their `intercept` forms is HTML in UTF-8 unless the answer says otherwise. An `error`, or a file that isn't there, fails the request instead of answering 404 or 500. `registerHttpProtocol` sends the page's method and headers, and `uploadData`.
- c3dd4fb: A script connected through `agents.debugging` pastes what it copied in a page.
- fc2c072: A PostScript file from the Scanner app has pages of the size chosen under **Page size**, Letter or A4.
- 2af23a9: Filling an app's login is safer:
  
  - `<webview>`'s `fillLogin()` types only in the page `loginForm()` found the form in. After the page goes to another site it resolves `false`.
  - The login form `askForLogin()` shows waits for the user's own edits to be submitted: a click on another field, a drop, a cut or an undo no longer sends it half done.
- ce475e8: Text over 1 MiB copied in a native app pastes in browser windows and Electron apps. A copy the desktop can't read no longer leaves the one before it to paste there, and an image it can't read keeps the text copied with it.
- 5360822: A download that comes unencrypted, such as from a router's page, asks whether to save it and finishes. The `domicile-prompt` is `file-insecure`.
- da57dcd: A screenshot canceled from a key binding, and a computer without Wi-Fi Direct, no longer log errors.
- c0977fe: The print dialog names the page being printed. It was titled "Print" for every page.
- 9e97085: Clicking or typing in a browser window an agent used by ref or earlier takes it back, as it does in a native window: the agent's mark goes.
- e928894: What was copied still pastes in native windows after the app it came from closes.
- c64b7f7: A window drawn with `wp_single_pixel_buffer_v1` shows its color, stretched by
  its viewport. The compositor skipped these buffers, so the window kept its
  last frame, or never appeared if it mapped with one. The compositor's commit
  trace names the attached buffer's kind (`attached`) apart from its size.
- 691d2c7: An Electron app's `nativeImage` is empty for a picture that isn't a PNG or a JPEG, as Electron's is, instead of throwing. Antares, which passes the address of a file as a `data:` URL for its icon, opens.
- 00a65e7: A page whose `screenKeyboard()` call timed out no longer leaves other input methods refused.
- 575c862: `domicile send-shell` gives a busy shell 5 seconds to run a command, not 1, before calling it failed: on a loaded machine the shell ran commands late and the terminal said they failed.
- 34f4903: An extension gets any key its manifest suggests, Chrome's own shortcuts included, such as Bitwarden's Ctrl+Shift+L, except those the shell names with `extensions.reserveKeys()`.
- cd7e775: `domicile --agents-full-control` lets every agent that asks in with full
  control, with no dialog, for a desk nobody can answer it on. Only the command
  line that starts the desk sets it. The launcher warns, the compositor logs each
  agent it lets in this way, the SDK reads it as `portals.agentsFullControl`, and
  manganese's bar shows an outlined "Agents: full control" pill the whole time.
  Stopping any agent ends it until the desktop restarts.
- 9dbdd36: The compositor raises its limit on open files, so many windows, or one app that leaks buffers, no longer end the desktop at the next client to connect. Programs it starts keep the limit it was started with.
- b204582: An application that asks to keep the screens awake and closes its request at once no longer keeps them awake.
- 2af23a9: Workspace switches take a third of the drawing work on a computer with no GPU.
- 1ff7820: A website takes a file or text dropped on it when the pointer stops before the release, even if it answers only `dragover`.
- 5118848: The sandbox lets go of the graph's copy of each module's program once the module is made: about 3 MiB less memory in an Electron app's main process.
- dd380a0: A wallpaper an application sets has at most 256 MB, a file name with a line break no longer discards the launcher's saved list, and the file picker saves nothing named `.` or `..`.
- a584760: The config reads its theme and display rotations as the wire's own `Theme` and `DisplayTransform`, so the two cannot drift. In `@domicile-desktop/sdk/config`, `ThemeMode` is now `Theme` and `Transform` is now `DisplayTransform`, and `@domicile-desktop/sdk/config-schema`'s `themeModeSchema` and `transformSchema` are now `themeSchema` and `displayTransformSchema`.
- 5128011: After a crash, a config that names a keyboard layout xkb doesn't have no longer stops the desktop from coming back. It runs on the last config that worked.
- bd463b9: Workers in an Electron app's pages load the app's own `app://` addresses and packed files, as they do in Electron.
- 014cd90: A program that connects to the engine's command socket and then sends nothing, or never reads its reply, no longer keeps every later `domicile` command waiting.
- 4366ec8: An Electron app's own schemes can have service workers (`allowServiceWorkers`), so VS Code's webviews load. The worker's script, its updates and what it loads come from the app.
- cd7e775: Copy and paste between an Electron app, such as Claude, and other apps works again after an agent has used the app. A press or key in an app's view (WebContentsView) takes the view back from the agent's own clipboard, and an agent's pointer and keys in a view copy to the agent's clipboard, not the user's.
- a0170d5: An agent's `click`, `drag`, `scroll` and `move_pointer` say which browser tools to use when they are refused: those reach a page on a workspace that isn't on screen.
- 731e881: `ask_to_use_desktop` asks the user again for an agent with only some windows, which keeps them if refused. The pointer tools refuse a point outside the last screenshot.
- 41d7119: A window or menu an app hides without closing it now leaves the desktop and no longer keeps the screens on. The app can show it again.
- ac077c0: An Electron app can send both ends of one `MessageChannelMain` away, one to a window and the other to a utility process, and the host relays between them, as VSCodium does to start its extension host. Before, the second end threw "a MessagePortMain goes elsewhere once".
- f5f53f7: A cast's apps are linked into its sound node only while something listens to it. PipeWire 1.0 cannot set up the ports of a node that runs, which hung shares and recordings of what plays sound.
- eb0785f: A page an agent acted in by ref, or a script drove, loses the focus they gave it when they leave.
- 68d804f: An Electron app takes messages of tens of megabytes from its pages without freezing, and lets go of its finished downloads.
- 9e97085: The desk shows on Intel Haswell graphics, such as a Surface Pro 3, instead of a black screen. Their display planes take no tiled ARGB8888, so the engine now scans such a buffer out as XRGB8888, as it already did for 10-bit formats on Gen 9.5.
- c441cdf: Bytes an Electron app sends over IPC, or a page sends it, arrive as bytes, so VSCodium's window gets past its splash.
- 49efd10: Agents read what a page shows in a frame of its own site, such as an embedded editor or form, and are told of a frame they can't read.
- f584359: An Electron app's `render-process-gone` gives Electron's reason (`killed`, `oom`, `clean-exit` and the rest) and the exit code, not always `crashed` and 0, and `app` hears it too. The engine logs each page process that ends.
- 90033ab: An agent's `list_windows` no longer shows a private window's title or address.
- 9ad1ed8: `domicile open --profile private <url>` right after the desktop starts opens its window once the profile has loaded, instead of freezing the desktop while it loads.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- 978d72a: An Electron app's `nativeImage` keeps the `scaleFactor` it is given, `createFromPath` reads `icon@2x.png` and its like beside `icon.png`, and `toBitmap` and `toDataURL` give the picture for the scale factor asked for. A tray icon uses the largest. `createFromPath` gives an empty image for a file it can't read, such as an SVG, instead of throwing.
- b3e12ae: Wi-Fi Direct TVs are found again after Wi-Fi goes off and on, and leave the cast list while it is off.
- 5dc7ecf: Settings creates the config file when there is none, instead of refusing the first change.
- 61a894f: `domicile` writes each relayed line, newline included, in one write, so a compositor line no longer lands inside an engine line on a shared terminal or log.
- 3711c63: The compositor reports a copy of a window's frame that viz keeps only once the display has drawn after viz took a newer frame. Before, a machine under load could log "viz kept a copy of this window's frame past the deadline" for a frame the display still showed.
- d529513: A `theme` option overrides a shell's Panda tokens at run time:
  `option.theme` in the SDK, `applyThemeOverrides` in the component library,
  and `runManganese({ theme })` and `shell_options.theme` in manganese. The host
  checks `theme` values the Settings app writes, and the Settings app shows a
  `theme` option as set in the config file.
- c354742: An app that adds a launcher through the desktop portal, such as a Flatpak browser installing a web app, gets it once you agree. The portal refused the answer.
- a227653: An Electron app's own requests (`net`, `session.fetch`, `WebSocket`) reach any address again, not only this machine.
- 9dda4ae: An edit to a file a config module reaches by a `tsconfig` path, a `package.json` `imports` name or `import "."` applies, instead of leaving the last values cached.
- 014cd90: A screen capture that leaves a window out shows the other windows with their mesh effects.
- Updated dependencies [bf58919]
- Updated dependencies [cf03845]
- Updated dependencies [1a0af82]
- Updated dependencies [de8a94d]
- Updated dependencies [db4fe2a]
- Updated dependencies [37e5470]
- Updated dependencies [acf1f91]
- Updated dependencies [0227ff2]
- Updated dependencies [8084ae9]
- Updated dependencies [55763ff]
- Updated dependencies [0e036c0]
- Updated dependencies [014cd90]
- Updated dependencies [b948428]
- Updated dependencies [69e12f9]
- Updated dependencies [6d9dea6]
- Updated dependencies [f7fad63]
- Updated dependencies [20191a8]
- Updated dependencies [a2bf607]
- Updated dependencies [b1f983c]
- Updated dependencies [71f49be]
- Updated dependencies [51460e6]
- Updated dependencies [4143d3c]
- Updated dependencies [79d8d48]
- Updated dependencies [0c5e4bb]
- Updated dependencies [fca1fa9]
- Updated dependencies [241b857]
- Updated dependencies [9049d89]
- Updated dependencies [3a3d179]
- Updated dependencies [9511236]
- Updated dependencies [7304b4c]
- Updated dependencies [5a7ecfa]
- Updated dependencies [3e0a991]
- Updated dependencies [492ef41]
- Updated dependencies [df9b9ec]
- Updated dependencies [d3dcb84]
- Updated dependencies [cf81dad]
- Updated dependencies [aef2cec]
- Updated dependencies [7ec6034]
- Updated dependencies [ab01163]
- Updated dependencies [88a71a0]
- Updated dependencies [2f57127]
- Updated dependencies [014cd90]
- Updated dependencies [2a2328a]
- Updated dependencies [d529513]
- Updated dependencies [6b62bda]
- Updated dependencies [a05d614]
- Updated dependencies [e6e624b]
- Updated dependencies [564c964]
- Updated dependencies [19fd61f]
- Updated dependencies [b24d698]
- Updated dependencies [71aa7cc]
- Updated dependencies [ac9d357]
- Updated dependencies [59fc4d9]
- Updated dependencies [9032149]
- Updated dependencies [f5eb2a5]
- Updated dependencies [50be65c]
- Updated dependencies [003f7a8]
- Updated dependencies [a9c7418]
- Updated dependencies [fb2d9c3]
- Updated dependencies [a537f10]
- Updated dependencies [57906ef]
- Updated dependencies [d85cc61]
- Updated dependencies [6a2a688]
- Updated dependencies [3227ed8]
- Updated dependencies [211927f]
- Updated dependencies [c76af17]
- Updated dependencies [0f3235c]
- Updated dependencies [53869ef]
- Updated dependencies [87c2610]
- Updated dependencies [50db8f5]
- Updated dependencies [aeb17b8]
- Updated dependencies [aef2cec]
- Updated dependencies [0b21ff1]
- Updated dependencies [e7631da]
- Updated dependencies [f2f2a39]
- Updated dependencies [7a54c77]
- Updated dependencies [ba6455f]
- Updated dependencies [aee310e]
- Updated dependencies [b61deb5]
- Updated dependencies [173803e]
- Updated dependencies [3d00b21]
- Updated dependencies [2285afe]
- Updated dependencies [0ee2e8f]
- Updated dependencies [aef2cec]
- Updated dependencies [1953af8]
- Updated dependencies [1521970]
- Updated dependencies [e473cc9]
- Updated dependencies [e8f1f41]
- Updated dependencies [3906867]
- Updated dependencies [0a271ee]
- Updated dependencies [196047d]
- Updated dependencies [fc566f5]
- Updated dependencies [ba6455f]
- Updated dependencies [9032149]
- Updated dependencies [20b26f3]
- Updated dependencies [2b62924]
- Updated dependencies [3d00b21]
- Updated dependencies [00abf2d]
- Updated dependencies [3cc9d3d]
- Updated dependencies [06fcd97]
- Updated dependencies [d89411a]
- Updated dependencies [0227ff2]
- Updated dependencies [e5bdc59]
- Updated dependencies [a2ecb94]
- Updated dependencies [0f3235c]
- Updated dependencies [286de9e]
- Updated dependencies [fc2c072]
- Updated dependencies [d532c3f]
- Updated dependencies [ffbf766]
- Updated dependencies [bd6ceb4]
- Updated dependencies [d9a6e1e]
- Updated dependencies [cfc4c78]
- Updated dependencies [5b6f014]
- Updated dependencies [fc2c072]
- Updated dependencies [ce95142]
- Updated dependencies [3866564]
- Updated dependencies [cefbf60]
- Updated dependencies [0317ce5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [0b21ff1]
- Updated dependencies [6468fb4]
- Updated dependencies [0f3235c]
- Updated dependencies [e9f60a5]
- Updated dependencies [20fe2b7]
- Updated dependencies [bc48487]
- Updated dependencies [aef2cec]
- Updated dependencies [a2bf607]
- Updated dependencies [72548d7]
- Updated dependencies [e1bc029]
- Updated dependencies [9045d2a]
- Updated dependencies [c7b527c]
- Updated dependencies [bf0f61a]
- Updated dependencies [a0767d2]
- Updated dependencies [5a08372]
- Updated dependencies [689daa6]
- Updated dependencies [217f82f]
- Updated dependencies [cf58ea8]
- Updated dependencies [90dc651]
- Updated dependencies [f885fd6]
- Updated dependencies [0f3235c]
- Updated dependencies [d20d893]
- Updated dependencies [7867395]
- Updated dependencies [35faa36]
- Updated dependencies [5b9aed8]
- Updated dependencies [0e738f1]
- Updated dependencies [d7596d7]
- Updated dependencies [ab01163]
- Updated dependencies [0b21ff1]
- Updated dependencies [75a1ab0]
- Updated dependencies [3c3374f]
- Updated dependencies [b4ffbb8]
- Updated dependencies [014cd90]
- Updated dependencies [7d08c85]
- Updated dependencies [ab01163]
- Updated dependencies [f0fed78]
- Updated dependencies [ffe9c77]
- Updated dependencies [7ec6034]
- Updated dependencies [f43cf4c]
- Updated dependencies [a6f52f5]
- Updated dependencies [56c09d7]
- Updated dependencies [0b21ff1]
- Updated dependencies [343876f]
- Updated dependencies [cbfa4d1]
- Updated dependencies [7e029af]
- Updated dependencies [3e5e3ff]
- Updated dependencies [df77e5d]
- Updated dependencies [7c1bae7]
- Updated dependencies [cefbf60]
- Updated dependencies [91fdd54]
- Updated dependencies [51460e6]
- Updated dependencies [0b21ff1]
- Updated dependencies [2759ed8]
- Updated dependencies [9e8ca7c]
- Updated dependencies [bb1ebae]
- Updated dependencies [9f34661]
- Updated dependencies [1bc9a96]
- Updated dependencies [584d729]
- Updated dependencies [03ade42]
- Updated dependencies [7d08c85]
- Updated dependencies [2c9d3e7]
- Updated dependencies [714f710]
- Updated dependencies [02e8509]
- Updated dependencies [ac8e8ca]
- Updated dependencies [2ac436e]
- Updated dependencies [d340890]
- Updated dependencies [d1cd0a1]
- Updated dependencies [a963ebf]
- Updated dependencies [2bbccf4]
- Updated dependencies [47c56ec]
- Updated dependencies [11f0869]
- Updated dependencies [d984e8c]
- Updated dependencies [d333f77]
- Updated dependencies [2ba58a2]
- Updated dependencies [ba6455f]
- Updated dependencies [014cd90]
- Updated dependencies [6142881]
- Updated dependencies [e27d0ea]
- Updated dependencies [aef2cec]
- Updated dependencies [ffe3ed7]
- Updated dependencies [4a60ec6]
- Updated dependencies [894d8e4]
- Updated dependencies [023e87d]
- Updated dependencies [e5ebfbe]
- Updated dependencies [ba6455f]
- Updated dependencies [fc2c072]
- Updated dependencies [8de878a]
- Updated dependencies [66e2b88]
- Updated dependencies [3d00b21]
- Updated dependencies [cc7a7f1]
- Updated dependencies [089b085]
- Updated dependencies [b977b8a]
- Updated dependencies [c6b991f]
- Updated dependencies [22bf4b5]
- Updated dependencies [8393b21]
- Updated dependencies [9f91f19]
- Updated dependencies [ed8ed08]
- Updated dependencies [d1cd0a1]
- Updated dependencies [8834d78]
- Updated dependencies [c375437]
- Updated dependencies [b2984a2]
- Updated dependencies [418e8c4]
- Updated dependencies [15cf669]
- Updated dependencies [e71a2f3]
- Updated dependencies [33ff97a]
- Updated dependencies [ba6455f]
- Updated dependencies [c8cee4c]
- Updated dependencies [0a52942]
- Updated dependencies [2a89fb2]
- Updated dependencies [a05d614]
- Updated dependencies [0c92ead]
- Updated dependencies [76dd7fc]
- Updated dependencies [6a2a688]
- Updated dependencies [e3d7275]
- Updated dependencies [4fc311d]
- Updated dependencies [6a2a688]
- Updated dependencies [ee93a60]
- Updated dependencies [564c964]
- Updated dependencies [9f51bca]
- Updated dependencies [205fac7]
- Updated dependencies [0227ff2]
- Updated dependencies [a389e6d]
- Updated dependencies [78df226]
- Updated dependencies [10b9bc9]
- Updated dependencies [55763ff]
- Updated dependencies [634a8e8]
- Updated dependencies [7d08c85]
- Updated dependencies [c224652]
- Updated dependencies [6925f52]
- Updated dependencies [fa847a5]
- Updated dependencies [55d3d53]
- Updated dependencies [cf5415d]
- Updated dependencies [bfc6e43]
- Updated dependencies [2af23a9]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [a584760]
- Updated dependencies [cefbf60]
- Updated dependencies [9480e23]
- Updated dependencies [f07fb2d]
- Updated dependencies [2a6155e]
- Updated dependencies [fc2c072]
- Updated dependencies [18f4439]
- Updated dependencies [4c5811c]
- Updated dependencies [bf0f61a]
- Updated dependencies [d529513]
- Updated dependencies [8b4741d]
- Updated dependencies [ba6455f]
- Updated dependencies [e9f60a5]
- Updated dependencies [9dda4ae]
  - @domicile-desktop/manganese@1.4.0
  - @domicile-desktop/app-settings@0.3.0
  - @domicile-desktop/builder@0.2.1
  - @domicile-desktop/app-scanner@0.0.1
  - @domicile-desktop/shell-simple@0.1.0
  - @domicile-desktop/app-history@0.1.0
  - @domicile-desktop/shell-splash@0.0.6

## 1.3.1

### Patch Changes

- 701bd16: The engine always starts the shell in the `Default` browser profile, never in the profile Chromium saved as last used.

## 1.3.0

### Minor Changes

- 7680c50: Extensions work in every browser profile. An extension the user installs from the Web Store or loads unpacked in one profile is installed in every other, starting on (off in a private profile) and switchable in each, and one they uninstall leaves them all. The tray shows the actions of the focused page's profile's extensions and opens their popups in that profile, so an extension switched on only in another profile, such as 1Password in a work profile, has its icon, popup and sign-in there. The SDK adds `extensions.setProfile`, and each action and popup request carries its `profile`.
- 9478a19: Each browser profile in the config is a Chrome profile of its own, with its own sign-ins, site data and extensions; a private profile keeps nothing past its last page. Shells get `domicile.browserProfiles`, each browser window's `profile`, `openBrowserWindow(url, partition, profile)` and `<webview profile>`. Private pages now open in the default private profile. Extensions stay out of it unless its `extensions` names them, rather than through `extensions.settings.<id>.private`.
- 87ac040: The compositor serves `xdg-system-bell-v1`, so a terminal's bell reaches the shell. `domicile.windows.bells()` streams each ring with the `appId` of the window that rang.
- 394ecc7: Electron apps can pop up menus (`Menu.popup`), as Claude's menu button does: the shell draws the app's menu where the button was pressed, with the same look as the app's menu bar, and the entry chosen runs in the app. Shells read a window's popup menu from `popupMenu` (`appPopupMenu` in `@domicile-desktop/sdk/app-menu`) and answer it with `domicile.browser.answerPopupMenu`.
- 2794947: Electron apps can make their windows fullscreen (`setFullScreen`), and they read and hear what the shell makes them (`isMaximized`, `isFullScreen`, `maximize`, `enter-full-screen` and the rest) instead of a window that always reads as normal. Shells read what an app asks from a window's `wantsMaximized`, `wantsMinimized` and `wantsFullscreen`, and report what they made it with `domicile.browser.setWindowState`.
- 0e71fa1: Games and VM viewers can confine the pointer to their window, or the part of it they name, and read raw mouse motion. On a console the engine holds its cursor inside the boxes the shell passes to the new `DomicileHost.confinePointer` (`pointer.confine` in the SDK), across monitors too; `DomicileWindow.pointerRegion` is the client's region. Relative motion now carries the mouse's unaccelerated deltas from libinput as `dx_unaccel`/`dy_unaccel`, so aiming no longer follows pointer acceleration, and a shell's warp still sends no motion. Manganese confines the pointer for the focused window that asks, and follows it as it moves.
- d173ce0: A monitor whose EDID reports 10 bits a channel now scans out in 10 bits where the GPU's planes take a 10-bit format, and its link is asked for 10 bits (`max bpc`), so gradients no longer band. Monitors through a DisplayLink dock stay 8-bit.
- 0bc17bc: Electron apps on the engine get `webContents.debugger` on a DevTools client of their own, and `takeHeapSnapshot`, `savePage` as MHTML, `insertText`, `stop`, `scrollToTop`, `scrollToBottom`, `getPrintersAsync`, `setImageAnimationPolicy`, `setWebRTCUDPPortRange`, `forcefullyCrashRenderer`, `saveVideoFrameAs` and `webFrameMain.collectJavaScriptCallStack`. A window that asks to be drawn offscreen is unsupported, so the app runs on its own Electron.
- f5fbd04: The desk config's `electron.apps` lists desktop file ids of installed Electron apps to run on the desktop's engine. The compositor writes a copy of each entry that runs it with `domicile open --electron`, first on the desk's data directories, so the launcher, links such as `slack://` and notification presses all start it on the engine, whatever the shell.
- 4acd3cd: `domicile open --profile <id> <url>` opens a link in that browser profile, and a link opened without one goes to its site's profile instead of always the default one. The SDK's `browser` gains `profiles`, a `profilesChange` event, `profileFor(url)`, `reopen(id, profile)` and a `profile` option on `open`.
- d0fbc5b: Turn your monitors off on demand with `domicile sleep-displays`, and back on with any key, click or pointer move, or `domicile wake-displays`. Your windows and workspaces stay where they were. Shells get the same through `displays.sleep()` and `displays.wake()`.
- b09fd4b: A window's subsurfaces are drawn inside the window itself, as other compositors draw them. Firefox and Tor Browser windows, which draw everything into a subsurface, now move, scale and fade with their window on workspace switches and other animations, and sit under the shell's overlays. Chromium's extension popups do too. Pointer and touch reach the subsurface under them.
- 23cbfe3: Add `domicile list-inputs [--json]`, which prints each keyboard, pointer and touch device the desktop reads: its kind, how it is attached, its USB or Bluetooth ids and its name. The engine reports the devices through a new `input_devices` callback.
- e4706b9: `domicile status` prints the shell, theme, keymap, lock, whether the screens
  are off, what keeps them on and what records or controls the desktop. `--json`
  for scripts.
- 6f3ec06: Settings has a Profiles page: a card per browser profile with its color, whether it is private and its extension switches, and one list of the sites that open outside the default profile. Profiles, colors, Private and the default change in the config; extension switches and sites added here are saved by the desktop, under the config's. Adding a site that is already listed points at its row. The engine's command socket answers `browser_profiles` and `pin_browser_site`, and `set_extension_enabled` takes a `profile`.
- 10b47c9: `domicile devtools` sends a DevTools Protocol method to a browser window's page, from a short list that reads and drives the page, and `domicile mcp` offers agents browser tools on it: `browser_snapshot` reads the page's accessibility tree, and `browser_click`, `browser_type`, `browser_key`, `browser_navigate` and `browser_screenshot` act on its elements by ref. `list-windows` gives a browser window's `engine_id`. Private windows are never driven.
- 996cc29: A shell can hear when nobody has been at the desk for a time it chooses (`session.idleAfter`), or a time before the screens blank (`session.idleBeforeBlanking`). These replace `session.idleWarnings` and the `idle.warn_before_seconds` setting, which are gone.
- 3e37020: A client asking to be minimized now reaches the shell as `WindowRequest.Minimize`. The shell can also set `WindowState.Resizing` on a window while it resizes it, and the client sees `resizing` in its configure.
- 38a59f4: `domicile logs` prints every part's logs, from the journal or, off it, the newest 10,000 lines the desktop kept. `domicile export-logs` writes them to one file to attach to a bug, with the desktop's version, shell, displays and inputs, and with web addresses and window titles hidden unless `--show-everything`.
- 60e7c7e: Settings shows "Not supported" in place of the HDR switch for a plugged-in monitor that can't show HDR. It learns which monitors those are from the new `which_monitors` question, which the compositor answers with each lit monitor's names and HDR state.
- 17236a3: Electron apps hear `session.cookies`' `changed` event, so Slack finishes signing in after "Open Slack" on its website.
- 2a1913f: A display profile can set a monitor's mode and refresh rate. `mode: [W, H]` now lights the monitor at that size, refusing the profile when the monitor does not offer it, and the new `refresh` (in Hz) picks the nearest rate the monitor offers. The SDK's `Display` gains `refreshMhz`, the rate the monitor scans out at.
- cd75f9a: Picture-in-picture video works: a video's picture-in-picture button, or a site's, floats the video over your windows in the corner of its screen. Drag it to move it, drag an edge to resize it, and point at it for play, pause, track, back-to-tab and close controls. Shells list the videos in `domicile.pictureInPicture` and show one with `<app picture-in-picture="id">`.
- 02708ac: Windows can draw in 10-bit (`ARGB2101010`, `ABGR2101010`) and half-float (`ABGR16161616F`) formats, over dmabuf and `wl_shm`, and keep their extra precision on the page. Over `wl_shm` they can also draw in `XRGB2101010`, `XBGR2101010` and `XBGR16161616F`. Output stays 8-bit for now.
- c454256: A display profile can drive a monitor in HDR (HDR10) with `hdr: true`, and set how bright ordinary content's white is there with `sdr_white` (203 cd/m² by default). It is off by default and used only where the monitor's EDID takes PQ and its connector scans out in 10 bits. The SDK's config types gain both fields, and Settings reads profiles that set them instead of refusing them.
- 09a3ad4: The profile menu switches the page's profile's extensions on and off. Every profile now has every extension the config names, switched on or off in it, so one switched off keeps its data. A profile whose config names its `extensions` has those switches locked to the config; any other starts each extension on (off in a private profile) and leaves it to the user. Shells get `browser.setExtensionEnabled(profile, id, enabled)` and each profile's `extensions`, `enabledExtensions` and `lockedExtensions`.
- f268f2d: A shell can open a scheme's links itself: `domicile.shell.links(["mailto"])` claims them, and `domicile open` (so `xdg-open` and apps' links) and the Email portal hand them to the shell instead of an app.
- fb07c3f: The config takes a `browser` section: browser profiles, the default and default private profile, and the profile each site opens in. Nothing acts on it yet.
- 24b88fb: Dragging the title bar or edge an app draws itself, such as a GNOME app's header bar or Firefox's tab strip, moves or resizes its window. The compositor checks the press is still held, takes it from the app, and reports `WindowRequest.Move` or `WindowRequest.Resize` (with a `ResizeEdge`); Manganese runs the drag as it does a Meta drag.
- 81215c5: A shell can name any window to a capture tool. Each window's `toplevelId` and each browser window's `toplevelId` is its identifier on `ext-foreign-toplevel-list-v1`, so a shell can hand it to a tool such as `grim -T` instead of matching by title. The compositor sends a native window's on `app_appeared` and the browser windows' on `browser_toplevel_ids`.
- 53319a2: The engine registers Electron apps' own schemes as it starts, from `--domicile-electron-schemes=app:standard,secure;…`, with Electron's names for the privileges (`standard`, `secure`, `bypassCSP`, `corsEnabled` and `supportFetchAPI`). Every child process gets the switch, so a URL parses the same in each. The Electron socket's `ready` names the schemes registered and their privileges. See docs/architecture/ELECTRON-APPS.md.
- d566f68: A cursor an app draws itself, such as a game's, an image editor's brush or a VM viewer's, now shows in place of the arrow. The compositor sends each image the app commits as a PNG on `app_cursor`, and `DomicileWindow.cursorImage` gives it to the shell as a CSS `cursor` value. Manganese sets it on the window's element.
- 86c57d9: An agent let reach the entire desktop can be remembered, and comes in without asking from then on. A running agent's reach can be changed from the bar, and Settings › Agents lists every agent connected or remembered, to stop or forget. `domicile list-agents`, `stop-agent` and `forget-agent` do the same. The SDK adds `PortalAnswer.Agent(reach, remember)`, `PortalAnswer.Change()`, the dialog's `current` and `remembered`, `portals.changeAgent`, `portals.agents` and `portals.forgetAgent`; `AgentDialog` draws the Remember switch and the change dialog, and the capturing indicator and Manganese's bar a Change button.
- 057faa5: The night light fades in and out instead of snapping, on every monitor including DisplayLink docks. `setColorTemperature` fades from the color drawn.
- 51a769e: `browser.clickMatch(id, selector)` and `<webview>.clickMatch(selector)` click the first shown element in a page matching a CSS selector, as a press of the mouse's main button does, and resolve whether one matched.
- 52e71af: Private windows are a private browser profile's: its extension switches say what runs there. The config's `extensions.settings.<id>.private` is gone, and a config that sets it is refused; so are the SDK's `inPrivate` on installed extensions and in `configureExtension()`, and the Settings app's and tray's "Allow in private windows". The tray now shows the extensions of the last focused page's browser profile ("Extensions in Work"): its icons are those switched on there, and its switches switch them in that profile, locked where the config sets them.
- dd0fb71: Games and VM viewers can read how far the mouse moved (`zwp_relative_pointer_v1`), to turn a camera or drive a guest's mouse. A shell's pointer warp sends no relative motion. Locking and confining the pointer come next.
- a77b1e0: Electron apps whose windows ask for Node.js in their pages (`nodeIntegration`, or `sandbox: false`) now run on Domicile's engine instead of falling back to their own Electron. Such a page gets its own unsandboxed renderer with Electron's Node in it, as Electron gives it; every other page stays sandboxed.
- 3662ef0: `domicile mcp` offers `stop_using_desktop`, so an agent done with the desktop ends its own session and leaves the bar. Its next tool call asks again.
- 88a822a: `domicile accessibility` prints a native window's AT-SPI accessibility tree, and `accessibility-act` clicks, focuses or sets the text of its elements by ref. `domicile mcp` offers them to agents as `app_snapshot`, `app_click`, `app_focus` and `app_set_text`, which work on hidden windows.
- 3698ea1: An agent stopped from the bar, or turned away, can ask again: `domicile mcp` offers `ask_to_use_desktop`, which shows the dialog again, so an agent that stays connected, such as one on claude.ai, isn't stuck refused until its session ends. After a stop, a remembered agent asks too, so a stop holds until the user says otherwise.
- 44c2ed4: Add `domicile subscribe [windows|displays|inputs|status]...`, which prints the desktop's windows, displays, input devices and status as JSON lines, then each again whenever it changes, like `swaymsg -t subscribe`.
- 5c11ddc: `domicile list-bindings` prints the running shell's keys and gestures in each
  binding mode and what they run. A shell command can now answer, and
  `domicile send-shell` prints the answer: Manganese's `get-workspaces` and
  `get-tree` answer with JSON, as `swaymsg -t get_workspaces` and `get_tree` do.
  
  Breaking: `onCommand` may return `Ok({ output })`;
  `shell.commands(help, bindings)` takes the bindings, which `bindKeys`
  describes for you; and `shell.answer(sent, ran)` takes the command's `Result`.
- 8c477cc: Name a monitor to turn only that one off, like `domicile sleep-displays DP-1`. It keeps its windows and workspace, and stays off while you use the others until `domicile wake-displays DP-1`. Shells pass the name to `displays.sleep()` and `displays.wake()`.
- a32a432: `domicile pointer`, `scroll`, `key`, `type` and `screenshot --fit` send input to the desk and see it, and `domicile mcp` offers them to agents as computer-use tools.
- 8e37f79: `domicile list-displays` prints each display with every name `sleep-displays`
  takes for it, its mode, layout, HDR and whether it is lit. `domicile
  list-windows` prints every window, native and browser alike. Both take
  `--json` for scripts.
- 202f8a5: An Electron app's `webContents` hears its page: `console-message`, `preload-error`, `unresponsive` and `responsive`, HTML fullscreen, media and sound (`audio-state-changed`, `isCurrentlyAudible`), favicons, `update-target-url`, `zoom-changed`, `did-change-theme-color`, `cursor-changed`, `preferred-size-changed` and `content-bounds-updated`. `before-input-event` and `before-mouse-event` can cancel the page's input, `input-event` hears it, and `sendInputEvent` sends it. `setAudioMuted`, `setUserAgent` and `setIgnoreMenuShortcuts` act on the page instead of doing nothing.
- bb9f4be: Apps can describe their colors with `wp_color_management_v1`: wide-gamut (Display P3, Adobe RGB, BT.2020) and HDR (PQ, HLG, scRGB) windows are drawn in the colors they mean rather than as sRGB. Every display still describes itself as sRGB until HDR output lands.
- befeb71: Gmail and Messages inboxes, the Gmail bar module and launcher bookmarks take a `profile`, the browser profile they open in, so two Gmail accounts can live in two profiles. A site's app window is now in a browser profile, its site's by default, and `domicile open --app --profile <id>`, `browser.openApp(url, { profile })` and `browser.fetch(url, { profile })` pick one.
- 4a4f057: Electron apps on the engine behave more like their own Electron:
  
  - Closing a window asks the app first, so an app that closes to its tray, as Slack and Element do, keeps running there instead of quitting.
  - `win.hide()`, `win.show()` and `show: false` hide and show a window, its page still running. The engine lists a hidden window with `isHidden`, and Manganese keeps it off every workspace until its app shows it.
  - A window's own title (`setTitle`, or `page-title-updated` prevented) is the one the desktop shows, so Claude Desktop reads "Claude", not "index.html".
  - `ipcRenderer` is an EventEmitter, so `ipcRenderer.emit` reaches the preload's own listeners. Element's preload calls it as it starts, and showed "Unable to load config file" without it.
  - Manganese draws an app window with its app's icon, in its title bar and in the screenshot and screen cast pickers, instead of its page's.
  - A window has the properties Electron gives for what its methods set: `autoHideMenuBar`, `menuBarVisible`, `fullScreen`, `resizable` and the rest, and its page `audioMuted`, `backgroundThrottling` and `userAgent`. Element reads `autoHideMenuBar` once its page loads.
- 9747fd9: An Electron app's `session.webRequest` listeners see its windows' network requests. `web_request_listen` names a session's events; each request then meets them as `web_request` lines, and `onBeforeRequest`, `onBeforeSendHeaders` and `onHeadersReceived` wait for `web_request_answer`, which may cancel, redirect, or replace the request's or the response's headers. See docs/architecture/ELECTRON-APPS.md.
- 60d225a: Add `domicile configure-display <display> <change>...`, which changes a monitor's mode, scale, position, rotation, adaptive sync, HDR and SDR white, or turns it on or off, until the desktop restarts, like `swaymsg output`. `reset` goes back to the config. The changes are laid over the profile that matches the plugged-in monitors, so a hotplug or a config edit keeps them.
- ebfad4b: A site's "Sign in with" account chooser (Sign in with Google and other account providers) now works, drawn by the shell: over the page after you press the site's button, or in the page's corner when the site offers it on load. Shells get it as the `domicile-identity` event on a browser window's element.
- 1036a91: Settings has a Troubleshooting page: **Detailed logging** turns on debug logging until the desktop restarts, and **Save logs** saves `domicile export-logs` to Downloads, with web addresses and window titles hidden unless you turn that off.
- 40c901e: Quiet by default: the compositor and the launcher log errors alone, and a desktop says one `domicile is up.` line with what it chose and its control socket (`DOMICILE_SOCK=` at its end), and `domicile is down:` when it ends cleanly. `domicile set-log-level` turns them up.
- bf01c26: An Electron app's preload has `ipcRenderer.sendSync` and `ipcRenderer.postMessage` with message ports. `sendSync` reaches the app as `ipc_send_sync`, and the page waits until the app's `ipc_reply`. Ports travel both ways: `ipc_post` carries a message and the ports that went with it, `port_post` and `port_message` carry what goes over a port, and `port_close` and `port_closed` say when one end closed. `page_gone` says a new document replaced a window's page, taking its ports. See docs/architecture/ELECTRON-APPS.md.
- 321a9b0: Add `domicile lock`, `focus-window <id>`, `close-window <id>`, `kill-window <id>` and `inhibit-idle -- <command>`. The window commands take the ids `list-windows` prints. `focus-window` asks the shell to show and focus the window, the same request an app's activation makes. `inhibit-idle` keeps the screens on until the command exits.
- ed4f85a: A monitor driven in HDR now describes itself to `wp_color_management_v1` clients as HDR10 (BT.2020 with PQ, its SDR white as reference, and its panel's black and peak as the target), instead of sRGB. A window prefers the description of the monitor holding most of it, and its client hears `preferred_changed` when the window moves to a monitor in a different mode or that monitor goes into or out of HDR; each output object hears `image_description_changed` then too.
- b10e007: The night light now works on a monitor driven in HDR. A gamma ramp there would bend the PQ curve the panel decodes, so the monitor keeps an identity ramp and the night light becomes a color matrix viz applies in linear light (`domicile_displays_set_color_matrix`). `wlr-gamma-control` clients get `failed` on such a monitor, since their ramps assume SDR.
- ec46c2d: An Electron app's sessions take `session_call`s: `cookies.get`, `set`, `remove` and `flushStore`, `clearStorageData`, `clearCache` and `setUserAgent`, each answered by a `session_result`. They act on the session's own partition, and a session's user agent reaches its windows' pages. See docs/architecture/ELECTRON-APPS.md.
- 69247ca: The tray has a menu of every icon at its end. Pin or unpin any app or extension icon, switch extensions on and off, and change what each can do: its options, which websites it can read, private windows, local files and user scripts, or uninstall it. Settings your config sets show locked. Shells get the same through `domicile.extensions.installed`, `setEnabled`, `configure` and `uninstall`. `Menu` holds check, radio and submenu items, and `ListRow` takes `actions` beside a pressed row.
- bc8db8f: Remove a copy from the clipboard history: `clipboard.remove(id)` in the SDK, and a Remove button and the Delete key in manganese's clipboard panel. Each entry says whether it is `current`; removing the current one empties the clipboard.
- e821d1f: A display profile can turn on adaptive sync (variable refresh rate, FreeSync, G-Sync Compatible) per monitor with `adaptive_sync: true`. It is off by default, asked for only where the monitor and driver report support, and retried without it when the driver refuses the modeset. The SDK's `Display` gains `adaptiveSync` (`unsupported`, `off` or `on`), which says what the hardware is doing. Settings now reads profiles that set `refresh` or `adaptive_sync` instead of refusing them.
- 4c6346e: An Electron app's windows load through its sessions and protocol handlers. `open_window` names a window's session, a partition inside the app's own. `handle_protocol` and `unhandle_protocol` send a session's requests for a scheme to the app as `protocol_request`, which the app answers with `protocol_response` (a whole body, a file, or a stream of `protocol_data` ending in `protocol_end`). A window opens a `file:` URL, or one in the app's own scheme, once its session handles that scheme, which is how `loadFile` works; `http` and `https` go to the network unless the session handles them. See docs/architecture/ELECTRON-APPS.md.
- 46d7737: Settings › Agents › Connect from the web turns on `agents.web`, which has the desktop run `domicile mcp --relay` so agents on the web, such as claude.ai, can reach it. Settings shows the desktop's address to copy into the agent, whether it is ready, and each agent signed in, with Sign out.
- eeb828a: Electron apps can share the screen. `desktopCapturer.getSources` gives one source the desktop's share picker stands for, as Electron does under Wayland, and a page's `getUserMedia()` with `chromeMediaSource: "desktop"` opens that picker, with the source's sound when asked. `session.setDisplayMediaRequestHandler` is accepted, and `getDisplayMedia()` opens the same picker, as Electron's `useSystemPicker` does.
- 8ff882e: Extensions can run in private windows. Each extension's chrome://extensions settings are now yours to set: whether it runs in private windows and on local files, whether it may run user scripts, and which sites it runs on (when you click it, on specific sites, or on all sites). Set them in the config's `extensions.settings`, by extension id, or in the Settings app, which shows the ones an extension can use while it is on and moves Options and Uninstall to the bottom of its row. A setting the config drops goes back to Chrome's default.
- c5712b3: Electron apps on the engine get `webContents.executeJavaScript` and `webContents.mainFrame`, a `WebFrameMain` for the page's one frame. Claude Desktop calls both as it starts, and ran on its own Electron for want of them.
- 7e433e1: The engine takes Electron apps on a new socket, `--domicile-electron-socket`, which the desktop passes and names to apps in `DOMICILE_ELECTRON_SOCK`. An app's `electron-host` says hello and opens app windows in the app's own partition, and hears each window load, change its title and close. See docs/architecture/ELECTRON-APPS.md.
- ffa2e05: `domicile mcp --relay` serves agents on the web, such as claude.ai, through Domicile's relay at `mcp.domicile-desktop.com`, or another. The desk dials out, gets an address named for its own key, and gets its own Let's Encrypt certificate for it, so TLS ends on the desk and the relay can't read what agents say. Signing in and asking on the desktop work as with `--http`.
- b9c14d1: Pages and the shell now compose text from an input method such as fcitx5 or
  IBus, as native windows do. Its candidate list does not show over them yet.
- 6e41263: An Electron app's window can ask for the user's attention, let the pointer through and take a shape (`flash_frame`, `set_ignore_mouse_events`, `set_shape`), listed to the shell with the window; the mouse's back and forward buttons reach the app (`app_command`); a page captures one of its app's windows by its `getMediaSourceId`; and an app opens `about:blank` and `data:` pages.
- 0a4d218: The SDK's `Display` gains `hdr` (`unsupported`, `off` or `on`), `peakLuminance` (the panel's peak in cd/m², zero when its EDID reports none) and `sdrWhite` (the white SDR content is shown at while HDR is on), so a shell can offer HDR only on the monitors that take it.
- 0099cfa: Shells and app modules are now cross-origin isolated, with no COOP or COEP headers: `crossOriginIsolated` is true and `SharedArrayBuffer` works, so threaded wasm and tools like the TypeScript language service run. Nothing they load is checked for CORP. Pages in a `<webview>` are unchanged.
- 9c805c4: Back and Forward list the pages that way on a long press or right click, as in Chrome. `<webview>` gains `history()`, `goToHistoryEntry()` and `goToHistoryEntryInNewWindow()` for shells' own menus.
- ff5a1d0: `domicile list-windows` marks private browser windows, and its `--json`
  gives each browser window's address (`url`) and whether it is private.
- 9bd54ab: The config can name a terminal with `terminal`, such as `["kitty"]`. When it does, applications that run in a terminal, such as htop and vim, show up in the launcher and under "Open with", and `domicile open` runs them in it. Meta+Return opens it in Manganese. Without one, nothing changes: Domicile still has no default terminal.
- 5857069: An Electron app's `setPermissionRequestHandler` answers its pages' permission requests in place of the shell: the engine sends `permission_request` while a session has a `permission_handler`, and the page gets the app's `permission_answer`. See docs/architecture/ELECTRON-APPS.md.
- a2cab16: `domicile exec <program> [<arg>...]` and the SDK's `KeyAction.Exec` start a program for any shell, found on the desktop's `PATH`, and say why when it does not start; a key's failed start is a notification. Manganese's `exec` command is gone: its `exec()` builds `KeyAction.Exec`. `domicile drag` replaces `pointer press`/`release`, which let go as each command ended, and `domicile type` presses Return for a line break. The MCP server gains an `exec` tool, and its `drag` holds the button.
- 65e63db: Agents read and drive an Electron app's views, which `list-windows --json` lists under its window and `devtools --view` reaches, and `screenshot --fit --area` zooms into part of the desk.
- 1f229ad: An input method's candidate list now shows just under the text cursor in
  native windows, moves with the cursor as you type, and goes above it near the
  bottom of the screen.
- 047dc57: `domicile mcp --http <address>` serves the Model Context Protocol over Streamable HTTP, for agents that connect to a URL. They sign in with OAuth, which `domicile mcp` serves itself, by entering a code the desktop shows in a notification; each session still asks on the desktop before it uses anything, and ends after 30 minutes unused.
- 09be8b7: Text fields in pages, web apps and Electron apps check spelling, in American English unless the config's `spellcheck.languages` says otherwise. The dictionaries ship with the engine and are never downloaded. A context menu event over a misspelled word carries `misspelledWord`, `spellingSuggestions` and `replaceMisspelling()`, and runs `add-to-dictionary`; manganese puts the suggestions at the top of the field's menu.
- da632d6: A shell can give you a way back from a VM or remote desktop viewer that holds your shortcuts. A chord bound `--inhibited Meta+Escape` stays the shell's while that window has the keyboard, and `keyboard.switchShortcutsInhibitor` turns the window's hold off and on. Manganese has a `shortcuts-inhibitor toggle` command to bind to it.
- 9b20adc: Capture tools that pick a window from the toplevel list, such as `grim` and
  `wf-recorder` through `ext-image-capture-source-v1`, now see browser windows
  too, and capture a browser window's page alone.
- 85ad296: Electron apps' menu bars reach the shell. The Electron socket sets a window's menu with `set_menu_bar`, and a browser window list includes it as `menu` (the entries as JSON), with `menuBarVisible` and `menuBarAutoHide`. A shell clicks an entry with `clickBrowserWindowMenu`, and the app hears `menu_clicked` with the entry's id. A `<webview>` also fires `domicile-guest-keyup` for a modifier let go of in its page, so a shell can tell an Alt tap from Alt held for a chord.
- 539ce11: An agent that signs in, such as claude.ai, no longer asks for a code: its page waits while the desktop asks "Let Claude sign in to your desktop?", and **Allow** signs it in.
- e4f3394: Right-click a video for "Picture in picture", and drag a picture-in-picture video's progress bar to move through it. Shells get the menu's `picture-in-picture` action with `canPictureInPicture` / `inPictureInPicture`, and `pictureInPicture.seek(id, seconds)`.
- e7b707c: The profile menu pins a site to a browser profile, so it opens there from now on. The engine keeps the pins across restarts, under the config's own `browser.sites`: a site the config names shows locked. Shells get `browser.pin(site, profile)`, `browser.siteFor(url)` and each profile's `pinnedSites` and `configSites`.
- 8a2777f: Electron apps' views (`WebContentsView`) reach the shell. The Electron socket opens a view with `open_window` and `"view": true`, and places a window's views with `set_views`. Each page's size goes back to the app as `resized`. A browser window list includes each view right after the window that holds it, with `parent`, `x`, `y`, `width`, `height` and `isHidden`, so the shell can draw it where its app asks or lay it out its own way.
- 291a7ee: An Electron app's window runs its preload. `open_window` on the Electron socket takes the preload's source, which the engine runs in its own isolated world before the page's scripts, with `require("electron")` giving it `contextBridge.exposeInMainWorld` and `ipcRenderer`. `ipcRenderer.send` and `invoke` reach the app as `ipc_message` and `ipc_invoke`, the app answers with `ipc_reply`, and `ipc_send` reaches the page's listeners. `sendSync` and message ports are not there yet. See docs/architecture/ELECTRON-APPS.md.
- 756c1bd: `domicile list-shell-commands` (also `send-shell --help`) prints the commands
  `send-shell` takes, as the running shell describes them. `send-shell` now fails
  with the shell's reason when the shell refuses a command or never says it ran
  it, instead of always succeeding.
  
  Breaking: `bindKeys` takes `commands`, describing what `onCommand` runs, and
  `onCommand` returns `Ok("ran")` or `Err(reason)`. `shell.commands(help)`
  replaces listening without a description, and `shell.answer(sent, refused)`
  reports how each command ended. Manganese describes all of its commands.
- 9ad6193: The night light now warms monitors with no gamma table, such as a DisplayLink dock's.
- 133ce8a: Browser profiles have an order. The config's `browser.order` lists profile ids, and the profiles it leaves out follow by id. The compositor sends the profiles in that order, so the profile menu and Settings list them that way.
  
  Settings' Profiles page moves a profile up or down. After its swatches, a color well takes any color, and the swatches now include the theme's cyan.
  
  In the profile menu, middle-clicking a profile opens the page in a new window of that profile, using `ListRow`'s new `onMiddlePress`. The profile button writes its name in black on light colors, where white would be hard to read.
- b95da52: An agent asks before it drives the desktop. `domicile mcp`'s first tool call runs `domicile agent`, which puts an `agent` dialog to the shell: the entire desktop, or only the windows the user checks. Every tool call after is checked against the answer, and the agent is listed as an `agent` capturing session, with what it did last, until it disconnects or the user stops it. The SDK parses them as `PortalKind.Agent`, `PortalAnswer.Agent` and `CapturingKind.Agent`; `<PortalDialogs />` draws the dialog and takes `omitAgents`; Manganese's bar shows each agent as a violet pill with a Stop button.
- 3d4b329: An Electron app's `setWindowOpenHandler` decides on its pages' new windows (`window.open`, `target="_blank"`, a middle click) before any opens. A denied window opens nothing, so a link the app hands to `shell.openExternal` opens in the user's browser with their sign-ins, not in the app's storage; an allowed one is a new `BrowserWindow` of the app, and `did-create-window` fires. `electron.profiles`, `domicile open --electron --profile` and the guess that sent noopener links to the browser are gone.
- 53ff70a: `domicile dev <entry>` serves a shell from its source with hot module replacement: an edit applies as you save, and with React Fast Refresh the shell keeps its state. Ctrl-C goes back to the shell it replaced. The engine reaches the builder's Vite dev server over a private socket, so no port opens.
- 9478a19: Pages open in the profile of their site: the most specific of the config's `browser.sites`, or the default profile. A link, the address bar or back and forward to a site of another profile moves the window's page there in place, keeping its window and its history. Shells get `reopenBrowserWindow(id, profile)` to move a page by hand and `browserProfileFor(url)` to ask where a site goes.
- a85afe8: Electron apps' message boxes reach the shell. The Electron socket asks a box over a window with `show_message_box`, and a browser window list includes the box it shows as `messageBox` (JSON), one at a time. A shell answers with `answerBrowserWindowMessageBox` (`browser.answerMessageBox` in the SDK), and the app hears `message_box_answered` with the button and the checkbox. A window that closes answers its boxes with their cancel buttons.
- 0bb6681: `domicile` prints grouped help, `domicile help <command>` and man pages (`man domicile`), and colors its tables and errors on a terminal unless `NO_COLOR` is set. `--json` output is unchanged.
- a188e78: `domicile idle-time [--json]` prints how many seconds nobody has used the desktop. Electron apps read it for `powerMonitor.getSystemIdleTime` and `getSystemIdleState`, so Slack and the like can mark you away.
- 689c56a: `domicile open --electron <entry|path> [-- <command>...]` runs an installed Electron app on the desktop's engine instead of the Electron it ships. It follows the app's desktop entry, through the wrapper scripts packages put around Electron, to the app's `app.asar`, and runs it with `electron-host`, which now ships with Domicile. An app whose page needs Node runs on its own Electron instead, with a notification saying so.
- d921f45: The engine now builds Electron's Node against its own V8 and BoringSSL, as Electron does, with Electron's patches to Node, V8 and BoringSSL. It is the first step toward Electron apps whose pages use Node running on the engine.
- 25522ef: Set how held keys repeat with `input.keyboard.repeat` (`delay_ms`, `rate`; 0 turns repeat off). Native windows and pages follow it, and a reload applies it without resending the keymap. The default is 500 ms and 25 a second.
- 19cc2c5: Tapping Super on its own opens and closes the overview, as it does on GNOME and KDE. Holding Super for a shortcut, a drag or a scroll still works as before. Shells can bind a tap of any modifier alone by writing just its name, such as `Meta` or `Alt`, in their keybindings.
- a5ade39: Games and VM viewers can lock the pointer (`zwp_pointer_constraints_v1`). The compositor offers the lock to the shell for the window under the pointer as `pointerConstraint`, and tells the client only once the shell holds a pointer lock on the window's `<app>` and reports it with `windows.pointerConstrained()`. The engine grants a shell's pointer lock with no click first and no browser bubble. Manganese locks for the focused window and lets go when the keyboard moves away. Confining the pointer to a window is offered but not taken yet.
- 5315b06: A video entering picture-in-picture grows out of its place in the page, and "Back to tab" shrinks it back in. Shells read where it was from the video's `source`.
- 19c8343: `domicile mcp` serves the Model Context Protocol on stdio, so agents such as Claude Code can drive the running desktop.
- 8f45df8: `domicile --version` prints the version, the commit it was built from, and the engine's release. A flag `domicile` doesn't take is refused with a short message, rather than passed to the shell builder as a shell.
- 0d72a18: Electron apps on the engine control their pages: `insertCSS`, `executeJavaScriptInIsolatedWorld`, `reloadIgnoringCache`, `capturePage`, `printToPDF`, device emulation, frame subscription, `copyImageAt`, `copyVideoFrameAt`, `adjustSelection`, caret browsing and the WebRTC IP handling policy. Windows have parents, modals and `setEnabled`, and `getProcessId`, `isWaitingForResponse` and the frame lookups (`webContents.fromFrame`, `webFrameMain.fromId`, `fromFrameToken`, `focusedFrame`) answer from the page.
- 6aad1fa: CSS `zoom` on an `<app>` zooms a native window's content and keeps it sharp: the client draws at its display's scale times the zoom, at a logical size that much smaller, so its buffer still fills the box. Popups share their window's zoom.
- 78f8fbf: A local shell's `package.json` can name its prebuilt module, as a package's does: `"domicile": { "shell": "dist/shell.js" }`. `domicile ./my-desktop` serves it, and a module named there is never sent to the builder.
- 947e5d3: Input methods such as fcitx5 and IBus now compose text in native windows:
  preedit shows inline as you type, and the text you pick is committed. On-screen
  keyboards and other tools that type through `virtual-keyboard-v1` work too. The
  candidate list is not shown yet, and pages and the shell do not compose from an
  input method yet.
- cda79ce: An Electron app's own schemes (`app://` and the like) now reach the engine. When an app registers a scheme the engine doesn't have yet, `electron-host` keeps it in `$XDG_STATE_HOME/domicile/electron-schemes.json` and the app runs on its own Electron this time; from the next engine start, `domicile` registers every kept scheme and the app runs on the engine.
- d405cb2: Electron apps now draw their own right-click menus, as on Electron: a page's context menu reaches its app as webContents `context-menu`, so Claude Desktop's, Slack's and Element's menus show.

### Patch Changes

- b90df3a: Web agents' calls through the relay no longer wait ~40 ms on each TCP acknowledgment: the relay, the desk and `domicile mcp --http` set `TCP_NODELAY`.
- d739269: The launcher treats `SIGHUP` as a stop: logging out of a tty login ends the graphical session, so units bound to `graphical-session.target` stop with the desk.
- 6c60aa9: `domicile devtools shell` reaches the shell's own page again: the desktop no longer looks "shell" up in list-windows before handing it to the engine, so agents' browser tools can read the shell's bars and panels.
- 85aee4f: Extensions the config installs, or the user installs in another profile, keep their data across restarts: Chrome no longer uninstalls them at every start.
- d57e6f6: Settings shows each extension's own icon, on the Extensions page and on each profile's card, instead of its initial, which stays for an extension without one. A profile card lists its extensions in two columns at most, so their names fit. The engine's extension list names each extension's icon file, which `domicile-app-host` hands to Settings as an image.
- 65f5ebc: Prebuilt engines and the newest `stable` packages are published in `cprussin/domicile-builds`, and builds older than a week are pruned, so watching `cprussin/domicile` notifies only of real releases.
- d3978bb: Electron apps' views show in their windows. The SDK lists them in `domicile.browser.views`, apart from `domicile.browser.windows`, so window lists, task switchers and tiling never treat a view as a window. Manganese draws each view over its window's page where its app asks, hides it while the app hides it, treats a click in it as a click in the window, and runs the app's menu keys pressed in it.
- 00b45bb: Electron apps hear their pages' navigations, as Electron's `did-start-navigation`, `did-navigate`, `did-fail-load` and the rest, and `will-navigate`, `will-frame-navigate` and `will-redirect` can stop one. A `beforeunload` that asks to stay asks the app's `will-prevent-unload` instead of the shell. `navigationHistory.restore` and `removeEntryAtIndex` work.
- 96c45d2: An Electron app's sandboxed preload gets the rest of Electron's `electron` module: `webFrame` (the main frame, with `frameToken`, `top`, `insertCSS`, `removeInsertedCSS` and the zoom), `crashReporter`, and `webUtils` and `nativeImage`, whose calls say they don't work yet. Its `process` has `isMainFrame`. A window's `webPreferences.additionalArguments` reach its page's `process.argv`, which the host sends as `open_window`'s `arguments`. Claude's preloads need all of these: without them they set up nothing, and claude.ai showed its web layout.
- c01a887: `domicile load-shell` to another shell drops the old shell's shortcut claims. Chords only the old shell claimed reach the focused window again.
- e6daba0: The engine is built on Chromium 160.0.8174.0.
- d765a9f: An Electron app's sessions fire `preconnect` and `spellcheck-dictionary-initialized`, emulate network conditions with `enableNetworkEmulation`, and keep their code cache where `setCodeCachePath` says. The app fires `gpu-info-update`, and has Electron's main-process `WebSocket` and `contentTracing.enableHeapProfiling`.
- c62a091: A site's notification carries the site's favicon as its application icon, instead of the browser's logo, so a page that gives no icon of its own is drawn as the site.
- 67875a1: Shells and apps can start Web Workers, dedicated or shared, classic or module, from their own files.
- ead2330: A monitor whose page flip never finishes, as a DisplayLink dock's can, no longer freezes the whole desktop.
- d6d5370: When the desktop falls back to drawing without the graphics card, Domicile now says so in a notification with a "Report it" button, and logs an error.
- 46aca63: A window on another workspace or behind a tab no longer keeps the display compositor waking at the screen's refresh rate, which kept the panel from saving power while idle.
- 1eb4799: An Electron app's sandboxed preload gets `process.versions.electron` and `process.resourcesPath`, which the host now sends in `hello` for every page, not only Node's. `webFrame.insertText` types at the page's focus, `webFrame.setVisualZoomLevelLimits` sets pinch zoom's limits, and the rest of Electron's renderer `process` (`contextId`, and calls such as `getCPUUsage` that say they don't work yet) is there, so a preload no longer finds `undefined` where Electron has an API.
- d59061f: The engine is built on Chromium 160, with its fixes and web platform updates.
- e713589: An Electron app hears its pages' `login`, `certificate-error` and `select-client-certificate` and answers them, and a `ClientRequest` hears `login`; a sign-in no listener takes still asks through the shell. Sessions gain `clearData`, `clearAuthCache`, `clearCodeCaches`, `resolveHost`, a working `preconnect`, `getStoragePath` and `storagePath`, the shared dictionary calls, `registerPreloadScript` and its kin, and a `serviceWorkers` that knows the running workers and fires their events.
- 0246a64: On a console, the pointer shows the desk's cursor theme right after undocking, instead of Chromium's own cursor until it passes over a native window.
- 193c954: On a console, the pointer keeps the desk's cursor theme when a monitor at another scale appears, such as after undocking. Until the theme loads at the new size, the nearest size already loaded stands in, instead of Chromium's own cursors. A pointer theme that falls back to Chromium's cursors now says why in the journal.
- 75410e6: A window is black, not white, until its page's first frame, so the desktop no longer flashes white between the boot screen and the shell.
- 55b0b45: GTK3 apps and Firefox no longer burn CPU asking to draw their own window frames over and over.
- 03dcccf: Holding Super for a moment and letting it go no longer opens the overview: only a quick tap, up to 300 ms, does. Shells can set another limit with `keyboard.grab("Meta", { longestTap })`.
- d15f3e6: A page that stays fullscreen after leaving it, so its window looks stuck, is now a bug Domicile reports: a notification with a "Report it" button, and an error in the log.
- 5ef4689: Typing in a window ends a group selection (Meta+A) around it. `<app>` and `<webview>` fire `domicile-key-delivered`, which names no key, for each key press their window gets.
- 44f2b63: A screenshot or screen cast of an Electron app's window shows its views, such as Claude's chat, where the app placed them, instead of only the page under them.
- 9ab7029: Focusing a popup focuses the window under it, so a click that focuses a native menu (Qt, GTK) no longer closes it before the click arrives.
- aa797e7: A page, browser window or move to a browser profile that is still loading now waits for it to load, instead of blocking the desk while it reads the profile from disk.
- 1f24dcd: The engine's logs for a page stuck at an old size say more about where its frames stopped: where its tiles' raster tasks are (queued, running, finished but never collected, or waiting on an image decode), what its scheduler is waiting on, and, when it gets no begin frames, why the GPU process sends it none.
- 771ba77: The night light warms the pointer on a monitor with no gamma table, such as one on a DisplayLink dock, instead of leaving it white and looking blue on the warm screen.
- e6daba0: Update dependencies.
- d032b0b: `domicile set-log-level trace` logs every message between the desktop and the shell, each commit and frame, configures, popups, monitors and control commands, each naming its window, surface or display.
- d2a68f5: `domicile sleep-displays <name>`, `wake-displays <name>` and a shell's per-display white point find a monitor by any name a profile matches: its connector (`eDP-1`), its panel (`BOE NE135A1M-NY1`) or its output name (`drm-<id>`). Before, a monitor with an EDID name answered only to `drm-<id>`. A name that matches no display, or several, fails listing every display's names. Profiles also match a monitor by its connector.
- 607db5b: An Electron app's downloads go where its session's `will-download` says, and its `DownloadItem` hears how they go, so Slack's downloads save instead of sitting as hidden temporary files.
- 274e12d: Night light and other color ramps set right after startup or a monitor change now stick, instead of being dropped until the next modeset.
- 3c6a947: At `domicile set-log-level debug`, the engine logs each window's embed and frame sink, monitors as it reads them, Electron apps' requests by type, and extension windows; at `trace`, each buffer imported and submitted.
- a575c6d: Sleeping or waking the monitor that hosts the desktop (usually the laptop panel) no longer moves the pointer to another monitor, so focus stays on the window you were using.
- fdc9064: Locking the desktop ends an application's held global shortcut, such as push-to-talk, instead of leaving it active until the next press.
- 9d0d2a1: On the power-saver profile, only browser windows you aren't using drop to 30 fps. The shell, native windows, Electron apps and the focused page keep their full frame rate.
- ada112b: A PDF no longer goes blank after you switch away from its tab and back.
- 183d286: A window's buffer the GPU read on several streams no longer crashes the compositor. A crashed compositor now restarts: the processes it started no longer hold its connection to the browser open.
- f658eb3: Each frame tells a DisplayLink dock only the part of the screen that changed, so its driver should use less CPU.
- 7f72671: The pointer being Chromium's while its theme loads, as on every start, is a debug line instead of three errors. A missing theme, or one lacking a cursor, is still an error.
- e7a6ae6: `domicile load-shell` serves a prebuilt JavaScript shell as it is even when its text reads like an import, such as `"Turn on notifications from 'fixture'"`. It now parses the module and reads only its real imports.
- e084c4d: `~/.config/autostart` entries start again with a Domicile session. The session target and the autostart target formed an ordering cycle, which systemd broke by skipping every autostart entry, the keyring's among them.
- 70c8440: A window holding a shortcuts inhibitor, such as a VM or a remote desktop viewer, now gets the three- and four-finger swipes and holds the shell binds, as it already gets the shell's key chords.
- 4d223de: Each app's scope is `PartOf=graphical-session.target`, so a desk's apps, and daemons they started, stop when its session ends.
- 7d9d62f: An app at a fractional scale, such as 1.5 or 1.2, no longer redraws its whole window on screen for every frame. Only the part that changed is redrawn. A DisplayLink dock compresses much less, which saves CPU and battery.
- 85bdbf2: Sleeping, waking or unplugging the monitor the shell runs on no longer restarts the shell.
- 5a70826: A video entering picture-in-picture grows out of its page again, the close button shrinks it back too, and neither way flashes. `<app picture-in-picture>` fires `PICTURE_IN_PICTURE_SHOWN_EVENT` once it draws the video.
- 044a046: `domicile mcp` tells agents to read windows through the accessibility tools and screenshot only what a tree can't show.
- a575c6d: Sleeping or waking one monitor no longer flashes the others.
- f0352b4: A window's buffer its app destroys is dropped only once the GPU has finished reading it. A window that resized and then sat still, such as GIMP or LibreOffice beside a browser window, no longer stays blank white.
- 633cf63: Electron apps log under their entry's name instead of `domicile`, and `electron-host` gives its own lines their priority: an Electron API Domicile lacks is a warning, one Electron lacks on Linux is a debug line. `domicile` run by a binding logs as `domicile-cli`, and the screen recorder's encoder is a debug line instead of an error.
- 7d558a7: PDFs no longer lose thin strokes in their text on a monitor at a lower scale than the desktop's highest, as on a docked laptop.
- d91a8a6: Menus from native apps now enter only the displays their window is on and draw at that display's scale, rather than at the densest scale on every display. They follow their window when it moves to another display.
- 5bd60a5: The engine keeps one spare renderer process at rest instead of two, so an idle desktop uses about 35 MiB less memory.
- 18484f4: A tray icon whose app was too busy to answer within 3 seconds, as apps starting at login can be, now appears once the app answers, instead of staying hidden until the app changes its icon.
- 01f4ed1: Pages drag text, images and links on the desk. The DRM and headless desks had no drag handler, so every drag ended before it started.
- e4a99c9: On a terminal, `domicile` starts with its version, a row per choice (the shell as asked for, paths under `~`, and the control socket), then ticks each part as it comes up.
- 5a896a8: Print takes a screenshot while the launcher is open. A shell screenshot asked for while the shell's screenshot dialog is up answers as that dialog does, instead of showing a second dialog once it closes.
- 2f0afb2: Electron apps' pages get Electron's user agent (`Name/1.2.3 Chrome/… Electron/…`), and `app.userAgentFallback` and `session.getUserAgent()` give it, so apps such as Claude tell they run in Electron. A page's `dom-ready` comes at its DOMContentLoaded.
- 00aa5ba: `domicile set-log-level <level> [<subsystem>...]` turns the logs up or down while the desktop runs, in the compositor and every engine process, until it restarts. `--reset` goes back to the starting levels.
- 83253e1: The engine is built on Chromium 160.0.8179.0.
- 13851e8: Animations no longer stutter on a monitor running adaptive sync. The engine used to treat each page flip on such a monitor as a vsync and push the next frame back by the time the last one took to draw.
- c7c7f0b: The engine logs an error saying what a page's compositor thread did when it goes 2 seconds without sending a frame at its new size.
- 4fc31d6: Electron apps can edit and search their pages. `webContents.undo`, `redo`, `cut`, `copy`, `paste`, `pasteAndMatchStyle`, `delete`, `selectAll`, `unselect`, `centerSelection`, `replace` and `replaceMisspelling` now work, and so do the Edit menu's roles, which used to fail when clicked. `webContents.findInPage` searches the page and answers with `found-in-page`, as in Electron, and `stopFindInPage` ends the search.
- bbb7bfe: A window no longer freezes at its old size after it moves or resizes on a desk with monitors of different densities.
- c13eedc: Agents read and drive the shell's own bars, panels and dialogs as text: `domicile devtools shell`, and the MCP browser tools' window `shell`.
- 60c7f6e: `domicile mcp`'s browser and app acts answer what they changed in the window, so an agent needn't read it again.
- dbb98b6: On a console, the pointer is drawn for the display the desk's host is on once the displays settle after a change, such as an undock. A hotplug could leave it drawn for a display that was gone, at scale 1. The journal now says which display the pointer is drawn for, when the theme loads, when a cursor is Chromium's own, and when a cursor change reaches no window.
- 5bba752: Correct why the launcher catches `SIGHUP`: every logout sends it, not only a tty hangup.
- 94e5909: Settings reads every key the compositor reads, such as `input.mouse`, `input.touchpad` and `terminal`, instead of refusing the config. Its schema is now `@domicile-desktop/sdk/config-schema`, a Zod schema generated from the compositor's config with its defaults filled in.
- ffe3faa: The desk's certificate request through the relay names only the desk's address. It had carried rcgen's default subject, "rcgen self signed cert", which Let's Encrypt refuses, so Connect from the web never got ready. A failed request now tries again after 2 minutes, doubling up to an hour, and **Try again** in Settings › Agents tries at once.
- 9a3e343: An extension's own page, such as 1Password's setup page, opens in the browser profile that asked for it instead of the default profile, where the extension may be switched off and its page loads blank.
- fa18894: The engine's log for a page that draws nothing at its new size names the page (renderer pid and URL), counts the frames the display dropped without drawing, and says when the page last showed a frame.
- 49e9059: On a virtual GPU (vmwgfx, virtio-gpu, qxl), the pointer's tip is drawn where clicks land: the DRM cursor carries its hotspot.
- c8a3c98: The popup saying an Electron app runs on its own Electron names the app, not the path it was started from.
- 4b439f6: While an agent is in, the desk turns on AT-SPI's `IsEnabled`, so Qt, Firefox and similar apps expose their accessibility trees to it.
- 154880f: The popup saying an Electron app runs on its own Electron is drawn with the app's icon.
- 0bf960f: A night light or gamma change now shows on a monitor at once, even when nothing on it is redrawing.
- d12fea0: `domicile mcp --http` treats every session of a chat that names itself in a tool call's `_meta["openai/session"]` as one agent, so ChatGPT asks once per chat and shows one pill instead of one per tool call.
- 0366f61: Sharing a screen or window in Google Meet shows the picker once. Meet restarts its capture as it starts, which used up the pick's one-time restore token; the restart now restores the same pick.
- e6e4c44: A window shown again after another workspace or tab draws from the tiles its page kept, instead of rastering the whole page in the middle of the slide.
- 7d6b0e0: Slack on the engine signs in again: a sandboxed Electron preload's `process` is an EventEmitter that says `loaded`, `document-start` and `document-end`, as Electron's does. Slack's preload threw without it and never exposed its `desktop` bridge.
- 734b506: `domicile open --electron` gives the app what its wrapper scripts set, such as a preloaded library, programs on `PATH` and extra flags, so an app wrapped by its package (as nixpkgs wraps Element and Claude) runs on the engine as it would on its own Electron.
- bf53631: The engine logs an error when a page goes 2 seconds without drawing at its new size after a resize, which leaves it frozen at the old size.
- 5900516: `domicile mcp --relay` dials the relay again after the computer moves to another network. The kernel kept probing the connection made on the old network for good, so the desk never heard it was gone and agents on the web got "Bad gateway" until it restarted.
- 25a7b55: Zooming a PDF zooms the document once: desk tabs take Chrome's manual, per-tab and disabled zoom modes from `chrome.tabs.setZoomSettings`.
- a575c6d: Sleeping or waking the monitor that hosts the desktop (usually the laptop panel) no longer shifts the picture on the other monitors for a moment.
- d6373e3: A shell's console messages keep their severity in the desktop's logs, so its errors show by default and `console.debug` shows at `domicile set-log-level debug shell`. `logger(subsystem)` from `@domicile-desktop/sdk/logger` names the part of the shell that said each line, filed as `DOMICILE_SUBSYSTEM` in the journal.
- 6642166: A desktop running a checked engine, as `main` does between an engine change and the next nightly build, says so in a notification and points you to stable or a release.
- ed5a83e: Fix memory filling up until the desktop crashes when every app draws with the GPU. The compositor now lets go of a window's old graphics buffers once the app frees them.
- 6db9de5: A page's link for an app, such as Slack's `slack:` sign-in link, opens the app the desktop's prompt named. The engine's `xdg-open` is `domicile open`, as every app's is, and `domicile open` has the compositor start the app it picks, as the launcher does, so it gets the desktop's environment whoever asked.
- dbc8eb2: The pointer follows a display's new scale or turn. After undocking, the laptop panel is scaled only after it is added, and the pointer stayed at 1x until a window opened.
- fdee121: Fix the lock screen not getting typed keys when a window had the keyboard as the desk locked. Locking now gives the keyboard to the page, and the engine keeps every key on the page while locked, logging an error if a window still has the keyboard.
- 0a56393: In the journal, each part's logs carry their priority and a name: `domicile-compositor`, `domicile-engine`, `domicile-shell`.
- fe6ce49: `domicile trace <file>` records the engine's trace events (frame production in the shell and pages, the display compositor, GPU and page flips) to a Perfetto trace. The engine reports to a socket beside the control socket, where `domicile trace` runs Perfetto's service while it records.
- ee4a5bd: The engine's log for a page that sends no frame at its new size also says, in full, what the page's tiles are waiting on.
- a1d96a3: A page whose renderer answers the browser with a reply to the wrong request crashes and offers a reload, instead of hanging. The engine logs each message mojo refuses, and why.
- 5c66a46: An Electron app's pages in its own scheme reach the LAN and VPNs with no Local Network Access prompt, so Element reaches a homeserver behind WireGuard.
- 51b4aef: The engine's log for a page that never acks a resize also names the page: its renderer's process, what kind of widget it is, and its URL.
- 2ce6387: The engine logs an error when a page stops being asked to draw, which leaves it frozen, and when a page drops a run of draw requests as out of date.
- 3927dd2: The engine shuts down cleanly when the desktop ends. A second SIGTERM, which a session end always sends, no longer kills it part way through saving its profile (patch 0259), and the launcher signals the browser alone and waits up to 15 s for it instead of 3 s. Before, every start counted the last session as a crash.
- 789a740: Extensions the config installs from the Web Store stay on across restarts. The engine grants their permissions, which Chrome otherwise found missing at each start and switched them off for. Switching an extension on grants its permissions too, and an extension the config names but never recorded, such as after a crash, uninstalls when the config drops it.
- 2d0971d: The desktop's logs are quiet by default again. Turning up one subsystem shows only that subsystem's engine lines, not every engine file's. Pages' and extensions' consoles appear only when everything is turned up. Apps the desktop starts log under their own names at `info` instead of as the compositor's errors, and the web-agent relay under `domicile-relay`. The engine no longer turns on a V8 flag its V8 rejects, which wrote "unrecognized flag" hundreds of times a boot. A broken unpacked extension is reported once, not once per profile and reload. Chromium's fallback art for the hidden pointer is no longer reported as an error.
- 7f72671: A page that has never drawn, such as a new page before its first navigation or an empty cross-site frame, no longer logs as a stalled page at ERROR. A page that drew and then stops still does.
- 7dc15f7: Electron apps start again on Domicile's engine. Slack died at start because the engine's Electron had no `app.requestSingleInstanceLock`; it has that now, and every other Electron API an app can call is there too. One the engine can't do yet hands the app to its own Electron with a notification saying so, instead of crashing it.
  
  An app whose wrapper script was just written no longer fails to open with "Text file busy" on Domicile's engine.
  
  Element and Claude run on the engine from their first start, since the engine now registers their own schemes before they ask.
- 99742b4: The engine lists cameras and microphones on the first ask instead of at startup, and answers that ask once they are listed. Chrome's dictation, which listed microphones as each tab opened, stays off. An idle desktop no longer runs Chromium's audio service (~35 MiB).
- 3f96dbf: `domicile set-log-level info` now tells what changed: windows opening and closing, the screens going dark and coming back, the desktop locking and unlocking, and screen casts starting and ending. `trace input` logs every input event, saying where it landed but never which key or what was typed.
- 7df5d66: Electron apps' clipboard and link handlers work without `wl-clipboard` or `xdg-utils` installed: Nix puts both on `electron-host`'s `PATH`, and distribution packages recommend them.
- 5ba3eae: - NixOS: the system build fails, saying how to fix it, when Domicile cannot load the system's graphics driver (a driver from a newer nixpkgs). Fix: `inputs.domicile.inputs.nixpkgs.follows = "nixpkgs";`.
  - The compositor reports a failed EGL renderer as an error, with an urgent "Graphics aren't working" notification; each render node libgbm refuses is logged with its reason.
- 70792da: Electron apps start on the engine more reliably:
  
  - Apps started at login wait up to a minute for the engine instead of failing at once.
  - An app whose package removed some of its unpacked files (nixpkgs' ChatGPT) starts.
  - safeStorage picks its backend the way Chromium does, from `--password-store` and the desktop, so Element no longer migrates its store and relaunches forever. `app.commandLine` now answers the switches the app was started with.
  - `session.allowNTLMCredentialsForDomains` is accepted, and Slack's `slack-webapp-dev` and ChatGPT's `codex-sandbox` schemes register from the engine's first start, so neither falls back on its first run.
- f7fae92: The engine logs an error saying what holds a page that goes 2 seconds without drawing at its new size.
- fa96f94: An Electron app hears its pages' state from the engine: their history, whether they're loading, which has the keyboard focus, their renderer's pid and whether it crashed. `webContents.navigationHistory` (and `canGoBack`, `goBack` and the rest) now walk the page's real history, `BrowserWindow.getFocusedWindow` and `isFocused` follow the page's focus, and `isLoading`, `isCrashed` and `getOSProcessId` answer truly, with Electron's `did-start-loading`, `did-stop-loading`, `focus`, `blur` and `render-process-gone` events.
- 9305fc5: A window's new buffer reaches the desktop only once the GPU has made its image. A window that resized and then sat still, such as Blender, no longer stays blank.
- bce2815: Pinching a PDF no longer magnifies its rendered image, which pixelated its text. Only the PDF viewer zooms it.
- 0f25a37: `domicile-miracast` runs as the user unit `domicile-miracast.service`, part of `graphical-session.target`, so it ends with the desk.
- 217a403: A `<webview>`'s download asks its element where to go before Chrome's one-picker-at-a-time queue, so a picker that is never answered no longer stops every later download in the profile from asking.
- 07e9ad2: Clicking an app's tray icon, or an entry of its tray menu such as "Show Slack", now shows its window even when it is in a hidden tab, on another monitor or on another workspace.
- bc3a82e: A `<webview>` hidden with `display: none` keeps its page's compositor viewport, so the tiles it kept are still there when it is shown again. Switching to a workspace with a browser window no longer rasters its whole page in the middle of the slide.
- 78e8b7f: A screenshot or screen cast the engine can't capture now fails at once with the cause, instead of timing out. Nested in a Wayland session whose GPU can't make dmabufs, captures now come in shared memory, so `domicile screenshot` works there.
- 501a4b1: The flake serves Domicile from a binary cache at `https://packages.domicile-desktop.com/nix`, filled for each commit `stable` moves to, so `nix run` and configs pinned to `stable` download Domicile instead of building it.
- 4be0576: Firefox takes the mouse. A subsurface whose input region leaves the pointer out, as Firefox's content surface's does, passes it to its window.
- e04bf9d: - The engine's GPU process loads Mesa's GBM backends and DRI drivers before its sandbox, so a card handed over later finds the libraries they link. On NixOS, LLVM was refused ("libLLVM.so.21.1: Permission denied") and the card showed only software output.
  - A driver that does not load logs the loader's reason as an error.
- 52a2a9c: Opening, closing and settling a browser window no longer rasters its page again every frame, which made these animations janky on heavy pages. A fading window also reuses its page's last drawing instead of redrawing it each frame.
- e03459a: ChatGPT opens again. It refuses to start on anything but OpenAI's own Electron fork, so `electron-host` hands it back to its own Electron before its main runs, with a notification saying so.
- dec9fc2: A page's `mailto:` link reaches the shell that claims `mailto:`, such as manganese's inbox picker. Chromium opens these links with `xdg-email`, and a desktop's `xdg-email` is `domicile-xdg-email`, which runs `domicile open` on the link its arguments make.
- 7e80ff9: A call to a page's widget sent just before the widget closes reaches it before the close, instead of being dropped with "came after the interface disconnected" in the log.
- Updated dependencies [6f4cabd]
- Updated dependencies [b7d85c0]
- Updated dependencies [d57e6f6]
- Updated dependencies [d3978bb]
- Updated dependencies [0ee4ce8]
- Updated dependencies [9f22031]
- Updated dependencies [6f3ec06]
- Updated dependencies [0492adf]
- Updated dependencies [996cc29]
- Updated dependencies [60e7c7e]
- Updated dependencies [cd75f9a]
- Updated dependencies [5090cbd]
- Updated dependencies [c454256]
- Updated dependencies [09a3ad4]
- Updated dependencies [24b88fb]
- Updated dependencies [86c57d9]
- Updated dependencies [52e71af]
- Updated dependencies [5a70826]
- Updated dependencies [57f6fe2]
- Updated dependencies [5c11ddc]
- Updated dependencies [befeb71]
- Updated dependencies [4a4f057]
- Updated dependencies [5b3650f]
- Updated dependencies [4b7a878]
- Updated dependencies [1036a91]
- Updated dependencies [1cbbfb5]
- Updated dependencies [f0a0a61]
- Updated dependencies [d1b3ab9]
- Updated dependencies [69247ca]
- Updated dependencies [eaa92c7]
- Updated dependencies [7921005]
- Updated dependencies [94e5909]
- Updated dependencies [bc8db8f]
- Updated dependencies [e821d1f]
- Updated dependencies [ffe3faa]
- Updated dependencies [46d7737]
- Updated dependencies [e3d8320]
- Updated dependencies [8ff882e]
- Updated dependencies [876c824]
- Updated dependencies [14704ae]
- Updated dependencies [3600d3b]
- Updated dependencies [9c805c4]
- Updated dependencies [9ea68bf]
- Updated dependencies [a2cab16]
- Updated dependencies [da632d6]
- Updated dependencies [539ce11]
- Updated dependencies [e4f3394]
- Updated dependencies [e7b707c]
- Updated dependencies [756c1bd]
- Updated dependencies [73dc50f]
- Updated dependencies [133ce8a]
- Updated dependencies [e458dd7]
- Updated dependencies [b95da52]
- Updated dependencies [1209f22]
- Updated dependencies [53ff70a]
- Updated dependencies [a5ade39]
- Updated dependencies [5315b06]
- Updated dependencies [f268f2d]
- Updated dependencies [4b89923]
- Updated dependencies [04baee9]
- Updated dependencies [0c5f1ce]
  - @domicile-desktop/app-settings@0.2.0
  - @domicile-desktop/manganese@1.3.0
  - @domicile-desktop/shell-simple@0.0.5
  - @domicile-desktop/app-history@0.0.5
  - @domicile-desktop/shell-splash@0.0.5
  - @domicile-desktop/builder@0.2.0

## 1.2.0

### Minor Changes

- c664ef4: Shells bind touchscreen swipes in from a screen's edge, written `edge:left`, `edge:right`, `edge:top`, `edge:bottom` or `edge`, beside their keys and touchpad gestures. A finger landing at an edge the shell binds waits until it is clearly coming in; a scroll or tap there still reaches the app underneath. Manganese swipes between a monitor's workspaces from its side edges.
- 1af639c: File access, client certificate, Bluetooth pairing and extension permission prompts now ask in the shell, over the page, instead of in Chrome's unstyled dialogs drawn over the desktop. Sites in browser windows can now be allowed to edit files they open. `<webview>` fires `domicile-prompt`.
- eba7d0d: Night-light apps such as gammastep and wl-gammarelay-rs work: Domicile speaks `wlr-gamma-control`, so each can warm, dim or curve each monitor on its own. While an app holds a monitor, the shell's night light leaves it alone, and takes it back when the app lets go. `displays.setColorTemperature(kelvin, display)` warms one monitor by name.
- af7415e: Hide the pointer while typing and after a pause in pointer input, with `theme.cursor_hide_when_typing` and `theme.cursor_hide_after_ms`. The next pointer move, click, scroll or touchpad gesture shows it again.
- bb1e4cb: A page's tooltips, the "send the form again?" question on reload and the "page isn't responding" question are now the shell's, instead of Chrome's. `<webview>` reports its tooltip as `tooltip` with `domicile-tooltip-change`, and `domicile-prompt` gains the `resend-form` and `unresponsive` kinds. Reloading a page a form posted to used to do nothing; it now asks.
- 8eaae53: Configure touchpad tapping, clicking, scrolling and typing suppression, and mouse acceleration and scrolling, through the desktop config. Choose native libinput typing suppression or configurable pauses. Apply settings on reload and device reconnection.
- 63db244: Chrome never draws a dialog over the desktop. Any Chrome dialog the shell has no answer for is canceled and logged, so a gap fails closed. Payment Request and FedCM ("Sign in with Google"'s account chooser) are off, so sites use their own checkout and sign-in pages, and picture-in-picture video is off since Chrome floats it in a window of its own. Document picture-in-picture still opens, as a shell window.
- d3bf90b: Touchpad swipes and holds of three or more fingers that the shell doesn't bind now reach the app under the pointer, so apps that use them work: in Manganese, which binds three- and four-finger swipes, holds and five-finger swipes go to the app.
- f592184: Shells bind touchpad gestures of three fingers or more beside their keys, in sway's `bindgesture` grammar such as `swipe:3:left`, and in the same modes. `DomicileHost.grabGesture()` and the `gesture` event carry every phase; `domicile.gestures` wraps them. Manganese swipes four fingers between a monitor's workspaces, and gains `workspace next_on_output` and `prev_on_output`.
- 18413ff: A link for an app, such as Zoom or Slack, asks "Open Zoom?" over its page in the shell's style, naming the app and showing its icon, instead of Chrome's unstyled "Open xdg-open?" dialog. A secure site can be let open these links without asking. Shells get `domicile-external-app` on `<webview>`.
- 69fe0d8: A page that can't load, has a certificate problem, is flagged as unsafe or crashes now shows a shell page with Try again, Go back or Continue anyway, instead of Chrome's own error and warning pages. `<webview>` reports why as `pageFailure` with `domicile-page-failure-change`, and `proceedPastWarning()` passes a warning.
- a354497: A site or proxy that asks for a username and password now asks in the shell, over the page, instead of in Chrome's unstyled dialog drawn over the desktop. `<webview>` fires `domicile-sign-in`.
- 71a8c7b: Keep a web page gliding after a two-finger flick, as native apps already do. The glide follows your fingers' own speed, so scroll acceleration doesn't make it overshoot. Resting or moving your fingers on the touchpad stops it.
- 9246b97: A page's color, date and time pickers and a text box's suggestion list are now drawn by the shell, hung from the control, instead of by Chrome. `<webview>` fires `domicile-picker` with the control's kind, value, suggestions and box, answered with `choose()` or `cancel()`.
- 411a31d: A finger on a native window reaches it as a touchscreen touch, so apps scroll, select and pinch as they do on any Wayland desktop. An app that reads no touch gets the first finger as the pointer and its left button. A finger on a window no longer pans or zooms the shell around it. A touchscreen with no `input.pointers` entry now covers the only display when there is one, so a laptop's own touchscreen works with no config.
- b8ccdba: Forward touchpad pinch gestures to native Wayland clients, including Google Chrome page zoom. Preserve the platform gesture phases, absolute scale, rotation and cancellation through the engine and `<app>`.

### Patch Changes

- 952d3ee: Fix web pages not gliding after a two-finger flick, and slow two-finger scrolls going missing soon after a flick.
- 7e3f354: Shells can use WebAssembly, so a shell can be written in Rust or another language that compiles to wasm. `examples/dioxus-shell` is one, in Dioxus.
- bc4a277: A closing window animates out with its contents again, instead of its picture vanishing at once. The compositor keeps a closed app window's surface, and the engine a closed browser window's page (muted), for a second while the shell animates it out.
- 2ec7ecc: A page's tooltips now wait Chrome's delay before showing, and a tooltip in a frame from another site (Bitwarden's autofill menu, a Cloudflare challenge) shows at the pointer instead of far from it.
- 9a150aa: Brings back the browser engine's speedups that the previous release turned off by mistake, while keeping workspace slides from redrawing the desktop on every frame.
- 9f763cf: Pinch works as on a Mac. A two-finger pinch magnifies the browser page under the pointer without reflowing it, and a native app gets its own pinch. Meta+pinch or Meta+two-finger scroll magnifies the whole screen around the pointer. A plain pinch over the shell does nothing.
- 8c2c52e: Fix WebGPU getting no adapter on NixOS: the Vulkan loader beside the engine is now nixpkgs' NixOS-aware one.
- 56275da: A touchpad pinch works with several monitors. With the pointer on any monitor but the one hosting the desk, a pinch did nothing, with or without Meta.
- 16f8ff4: App windows no longer flash white while they resize. An app may throw away a frame the screen is still showing, such as one drawn at its old size. The engine now keeps that frame until the screen is done with it, instead of drawing a blank in its place.
- a542f66: On a console, the pointer keeps the desk's cursor theme when it comes back from hiding over a window that names no cursor, instead of switching to Chromium's own arrow.
- 9554847: A pointer hidden by typing stays hidden when the shell moves it to follow keyboard focus, such as on switching windows, opening one or closing the focused one. Only a hand on the mouse or touchpad shows it again.
- a006e48: The GPU process no longer runs without its seccomp filter, at random, when a thread it joined just before its sandbox started is still listed in `/proc`.
- d69b2f4: A page's notification names its browser window, so only the Gmail inbox's own window has its duplicate notifications cleared; Gmail in another window notifies again.
- f14ec1c: A tty desktop whose graphics card cannot draw, even on the CPU, no longer restarts its GPU process forever on a black screen. Chromium's GPU crash limit is back on, and when no GPU mode works `domicile` stops with "renderer unavailable" and exit code 69.
- d83d2d9: Closing kitty, or another app that frees its last frame before it closes, animates with its contents again, in a tab group too. The compositor keeps a frame still on screen until it is replaced or the window's close animation ends.
- c7973a8: A pinch on a window keeps going when a pinch begins for a window the pointer is not on, instead of ending.
- 7166899: Show GPU-drawn apps on NVIDIA drivers whose EGL can't list devices, by opening the GPU through GBM instead
- 27e6e33: A machine whose EGL lists no devices and whose render nodes have no GBM, such as a VM without 3D, renders in software instead of serving `wl_shm` clients only.
- 4b5b6f7: On a tty, a website's own pointer image (such as the hand over a Google map) turns with a rotated monitor instead of showing on its side.
- e8696d9: `domicile load-shell` goes back to the shell you had when the new one fails to run, and prints why.
- cdb3534: Stop touchpad flicks in native apps from scrolling far past where you aimed. Native apps get libinput's scroll distance and run their own momentum; scroll acceleration now applies to pages only.
- Updated dependencies [76c4390]
- Updated dependencies [c664ef4]
- Updated dependencies [7371c33]
- Updated dependencies [bc45b4c]
- Updated dependencies [b3e7457]
- Updated dependencies [62ccd23]
- Updated dependencies [af7415e]
- Updated dependencies [d69b2f4]
- Updated dependencies [174918e]
- Updated dependencies [e2418db]
- Updated dependencies [f592184]
- Updated dependencies [50318b4]
- Updated dependencies [56adc6f]
  - @domicile-desktop/manganese@1.2.0
  - @domicile-desktop/app-settings@0.1.2
  - @domicile-desktop/app-history@0.0.4
  - @domicile-desktop/builder@0.1.2
  - @domicile-desktop/shell-simple@0.0.4
  - @domicile-desktop/shell-splash@0.0.4

## 1.1.2

### Patch Changes

- 0d1d2dd: On a tty, a VMware guest with 3D on composites on the GPU instead of the CPU.

## 1.1.1

### Patch Changes

- 8d8417d: App windows show when the engine's GPU process falls back to software, as in some VMs: the compositor sends them in memory instead of leaving them transparent.
- c44f0f2: A desktop on a tty in VirtualBox (VMSVGA) or VMware with 3D acceleration off composites on the CPU, so app windows show instead of staying transparent.
- Updated dependencies [93e6a4b]
  - @domicile-desktop/manganese@1.1.1
  - @domicile-desktop/builder@0.1.1
  - @domicile-desktop/app-history@0.0.3
  - @domicile-desktop/app-settings@0.1.1
  - @domicile-desktop/shell-simple@0.0.3
  - @domicile-desktop/shell-splash@0.0.3

## 1.1.0

### Minor Changes

- fe90bca: App windows can belong to an app id, and a launch can reuse that app's open window instead of opening another: `domicile open --app --id <id> --reuse focus|navigate <url>`, or `browser.openApp(url, { id, reuse })`. Windows list their `appId`. `browser.countMatches(id, selector)` counts elements in a browser window's page, hidden or not.
- fff3e24: A window's screen cast carries its app's sound, and a monitor's every app's, in a PipeWire audio node beside the video.
- 64ffcb7: `domicile theme [light|dark|toggle]` switches the desktop's theme from a terminal, or prints it. It works with any shell and needs no pointer.
- eca2588: Clipboard history rows show a thumbnail of a copied image: `DomicileClipboardEntry.thumbnail` is a small PNG `data:` URL (empty for none; the SDK gives `undefined`), and `RowTile` takes a `picture` to draw in place of its glyph.
- f15f43a: The clipboard history is wider and shows more of each copy: up to four lines of text with its line breaks, and a larger image preview beside its size. What is on your clipboard gets its own group above what was copied before. The compositor previews 480 characters and makes thumbnails up to 256 px. `RowTile` drops its `picture` prop.
- 0ba4ab7: `domicile monitor <name> <W>x<H>[@Hz]` adds a virtual monitor until stdin ends, resizing it to each size read.
- e455955: `domicile open <file|folder|url>` opens anything: a web link in a browser window, anything else with its type's default from `mimeapps.list`, supertypes counted (a `text/plain` default opens Markdown and source code). `domicile open --app <url|module>` opens a site or app module as an app. Domicile's `xdg-open` and the launcher's Enter run it, so apps, terminals and the launcher agree. `open-url`, `open-app` and `run-app` are gone: use `open` and `open --app`.
- f3156a1: Emulated input (remote desktop, input sharing) on a desktop on a TTY now reaches the shell and the lock screen, as on a headless desktop. A headless desktop's monitors draw at their own scale, and emulated pointers land where they point on a scaled or rotated monitor.
- 56e1c22: File picker polish:
  
  - New folder button, and a Hidden files toggle (Ctrl+H).
  - The listing updates when the folder changes.
  - The save name box no longer walks a `/`.
  - No key help in the sidebar; full-size sidebar buttons.
  - Portal labels drop GTK's `_` access key marks ("_Save" shows as "Save").
  - `System.createDir` (`create_dir`) makes a directory. `FileRequest.list` is replaced by `FileRequest.folders` (`systemFolders` in `@domicile-desktop/component-library/folders`).
- e42226f: `theme.force_dark` names sites, such as `mail.google.com`, that the browser draws dark with Chromium's automatic dark mode while the theme is dark, for sites with no dark theme of their own.
- 5955f66: On a headless desktop, input from a remote desktop app (EIS) reaches the shell and its lock screen, so the desktop can be driven and unlocked with no keyboard or mouse attached. Screen casts of a headless desktop now show the pointer.
- 401b0b4: `OZONE=headless` runs a full desktop with no display device or seat, such as on WSL2. Its monitors are virtual ones the shell adds, and screen casts show each one. Apps draw in shared memory, GL apps included.
- a999398: The keep awake panel draws each app's own icon. `idleHolds` now hears app ids, for the shell to name and draw with `useApps`, instead of names.
- 9d4a876: The keep awake pill names the website a browser window keeps the screens on for ("Kept awake by youtube.com"), with its icon, instead of the engine. `<webview>` gains `wakeLock` and `domicile-wake-lock-change`, and the compositor lists the engine's own hold as `domicile-browser`.
- 44d0983: Switch keyboard layouts at runtime. `input.keyboard.keymaps` lists named keymaps; the first is the one the desktop starts on. The `keymap next` and `keymap <name>` commands switch every keyboard and show a toast, and the new `Keymap` bar item, in the default bar left of the theme toggle and on the lock screen, shows and switches it. The item's list and the toast show xkb's name for each layout. A switch lasts until the desktop restarts. The shell option `keymap.hideDefault` hides the item on the first keymap, and the Settings app's Keyboard page edits the list.
  
  The component library adds `ChoiceRow` (`RadioRow`, `CheckboxRow` and `ChoiceList`), the screenshot picker's rows as a component, and `ChoiceToast` takes a `detail` line.
- b2c6fd5: Cast the desktop to Miracast TVs (Fire TV, Roku, Samsung, LG, Windows wireless displays) over Wi-Fi Direct or the LAN. The new `domicile-miracast` service runs each cast; `miracastCast(domicile)` in `@domicile-desktop/sdk/miracast` is its backend, and the `Cast` bar item lists its TVs.
- 3da1465: `domicile monitor` takes an optional scale after the size, like `domicile monitor TV 3840x2160 2`, and so does each resize line on stdin.
- 93f015d: A page can ask for window management, local fonts, idle detection and automatic downloads. The shell asks the user, and Settings and the site panel show each.
- fccc784: Automatic brightness and a night light, as on macOS. The backlight follows the room's light from iio-sensor-proxy and learns from the levels the user sets. The night light warms every monitor from sunset to sunrise in the time zone's city, or on custom hours, with a switch in the brightness popover. Both are on by default and set in the Settings app's Shell page or under `shell_options`. Shells set the color temperature with `domicile.displays.setColorTemperature(kelvin)`.
- 2bf4b18: A desktop whose machine lacks the lock's PAM service, such as a `nix run` trial, does not lock: locked, nothing could unlock it. An urgent notification, "This screen won't lock", says so at startup, and the log names the file to add. Adding it turns the lock on with no restart. The Manganese page notes this under its trial command.
- cd52ce3: The launcher's "Open with…" now lists first the app Enter opens the file with, so the two always agree. `domicile open --which <file|url>` prints the app `domicile open` would run, and the desktop puts its own `domicile` first on its apps' `PATH`.
- bbf849b: A client can ask to be laid out at a named place in the shell's page (`domicile_anchor_v1`). Shells read it as `DomicileWindow.anchor`.
- 93f015d: A page's `getDisplayMedia()` reports the surface picked (window, browser window or monitor) and, when it asks for audio, gets the source's sound. A browser window is captured as a tab, with its sound, `cropTo()` and capture handle.
- 3bb9bd5: A download's file picker starts in the download folder (`XDG_DOWNLOAD_DIR`). The file chooser event has `currentFolder`.
- 52a1d65: The screenshot and screen share pickers draw a window that is not on screen, such as a tab behind another, in place of the desk when it is picked. `System.previewWindow` draws one, through the compositor's new `preview_window` system call.
- 3e5b976: The print dialog labels every option and saves to PDF: pick "Save to PDF" as the destination, then where to save it.
- 1c7e183: The desktop stays smooth while the machine is busy without joining the `domicile` group: the engine asks rtkit to raise its drawing threads when the limits refuse. The NixOS module enables rtkit, and the packages recommend it. The group is optional and gives the most reliable result.
- 2430e48: Screen recording: `domicile screen-record` and the Screen Record launcher entry pick a screen, window or region and record it with its sound to `~/Videos/Screen recordings/`, with a floating toolbar (pause, resume, stop, discard) left out of the recording.
- 9fd298a: The screen share picker offers browser windows, streaming the page alone, and previews each source on the desk. The screenshot picker shows the same preview tiles.
- 33444d9: Settings has a Site data page: each site that stores cookies or other data, its size, and a button that removes it.
- 912dcac: A desktop on a tty lights a screen with no 3D (2D virtio-gpu, Hyper-V, simpledrm, vkms): the engine composites on the CPU and windows reach it in shared memory. `DOMICILE_SOFTWARE_COMPOSITING=yes` or `no` overrides the guess.
- 6c3db42: A virtual monitor can be resized in place with `resize`, keeping its output, windows and casts.
- 9c89f16: A virtual monitor can have a scale of its own, such as 1.5, when added or resized (`addVirtualMonitor` and `resize` take `scale`).
- ca86667: A shell can add a monitor with no connector, which the desk extends onto and only a capture shows, with `system(domicile).addVirtualMonitor()`. Casting to a TV extends the desk this way.
- f50a783: Wayland capture tools (`grim`, `wf-recorder`, OBS's wlroots capture) copy from a running cast of the monitor, frame after frame, into shm or dmabuf buffers, and get only frames with damage they have not seen.
- cd5614b: Wayland capture tools can list windows (`ext-foreign-toplevel-list-v1`) and capture one alone, and follow the pointer with a cursor session.
- ee1cc17: `<webview partition="persist:name">` gives a page storage of its own, kept on disk; any other name keeps it in memory. `openBrowserWindow(url, partition)` opens a window in one, listed with its `partition`. A page's own navigation fires a cancelable `domicile-will-navigate` first.

### Patch Changes

- 58dac0a: An app module's system calls survive a compositor restart: the engine ends them with `compositor_gone` and dials the new compositor, so the SDK's watches and D-Bus matches listen again.
- dba9bdb: An idle blank turns the monitors off. The engine left every connector it was told to turn off out of the modeset, so the screens kept showing the desktop. A profile that turns a panel off turns it off too.
- c49b1d6: The screens stay off once they blank: a pointer that did not move no longer wakes them.
- 866cf8e: Video calls and films in a browser window keep the screens on. The compositor serves `org.freedesktop.ScreenSaver`, so a screen wake lock (Google Meet, YouTube) holds the desktop awake while its window is shown.
- 1dbe9e4: A browser window screen cast draws the pointer over the page.
- af3a4e8: Fix black recordings and casts of a browser window: its stream now starts at the page's size instead of one pixel.
- 8494716: On a tty, the engine takes each graphics card from logind, which hands DRM master over on a console switch, and keeps reading the keyboard and mouse while logind answers.
- 0af60e0: A screen cast draws the pointer at the screen's scale, so it is a normal-size arrow on a HiDPI screen rather than a speck.
- 623860a: While a TV is cast to, the desk holds off idle blanking and holds notification banners, which the TV could show. `inhibitIdle` takes the reason the portal is told.
- 5fc22c6: Sharing part of a hidden window from a page no longer reopens the picker: the restore token keeps the part while the compositor runs.
- 4759ab2: A fractionally scaled window's screen cast draws the pointer where it is, at its size.
- 47716fe: Screen casts drawn on the GPU show the pointer wherever it is, not only near the top left corner.
- dc2e78f: Screen casts draw the pointer that is on screen, such as a hand over a link, instead of a fixed arrow.
- 952fc0a: A TV the desktop extends onto goes above the monitors, centered, so the pointer reaches it by going up.
- 4594119: The shell no longer crashes when an animation ends just as a page with text stops being opaque: the engine waits for the frame it is about to show before redrawing that text.
- 1161efd: `domicile --help` (or `-h`, `help`, or `<verb> --help`) lists every command.
- 22844b3: Docs audit: Wayland-only app support and the apps we check, the config schema served from domicile-desktop.com, locking in a `nix run` trial, portal requests a shell must answer, a complete packaging example, GPU troubleshooting for users, a NixOS flake example, differences from Chrome, and contributor-only sections labeled in the package references.
- eda45b9: A window drawing faster than the engine can show it no longer crashes the engine's GPU process: while viz is 16 frames behind, the engine holds the window's newest frame and drops the ones it replaces.
- 17064a7: A browser window whose `<webview>` moves in the shell's document shows its page again where it lands. Before, the page stayed detached and the window froze, which happened when a window crossed monitors while being resized.
- 93f015d: A browser window's `<select>` and other popups stay on the monitor they open on, rather than opening across a seam.
- ecd3fba: An extension's `action.openPopup()` opens its popup in the tray, so Phantom's tray button opens Phantom. The SDK reports the request as `extensions.on("popup")`.
- 62a671f: An extension's `sidePanel.open()` opens its side panel as a tiled window of its own, with no address bar, so Phantom, which opens in its side panel by default from 26.37, opens again. A popup an extension asks for opens under the icon that was clicked, on that monitor, not on the focused one; the tray state gains `clicked`.
- 506b12f: Apps known only by an id that no desktop entry uses, such as `com.chromium.Chromium`, are named by a matching entry or a readable form of the id ("Chromium") in portal dialogs, the sharing indicators, global shortcut conflicts and portal notifications.
- 8ffb4c5: On a device whose render node allocates no GBM buffers, such as vgem under WSL2, the compositor allocates on the device's primary node, so shared-memory windows and casts are no longer blank there.
- 73dd960: Gmail's new-mail notifications are drawn with Gmail's site icon, the one the launcher shows, instead of a letter. A notification's picture may be an image's `data:` URL.
- 6730912: A browser window hidden behind a tab can be screenshotted, previewed and shared: the engine lists it as `isCaptured` while a capture runs, and manganese keeps it laid out under the shown tab. The screenshot and share pickers keep their size when a pick shows a preview. A shared screen's cursor reaches consumers that read it as metadata, such as Chrome.
- 2a87739: The screenshot and screen cast pickers take a part of a window that is not on screen, dragged over its preview.
- 4b76732: A hidden window, on another workspace or behind a tab, no longer keeps the screens on with its idle inhibitor. It holds them again once shown, as the protocol asks.
- b16913f: Typing or pointing in a browser window or the shell keeps the desk awake, so it no longer locks under somebody typing.
- b0e0a13: The keep-awake eye names what holds the screens on as you know it (Claude, not com.anthropic.Claude), from each application's desktop entry.
- 901b871: The keystroke latency run divides by the display frame viz reports, not an assumed 60 Hz, and also reports `commit to present` from viz's presentation feedback. Its guard allows `commit to pixel` the probe's floor plus one frame, so a 120 Hz panel passes.
- fc744c5: The launcher lists matching files shallowest first, so files near home come before ones deep in a tree.
- 1fb14ba: Launcher file search lists files and folders whose name matches before those that match only in a parent folder's name, even when the parent-folder matches are shallower.
- 4ac3c0d: The launcher previews PDFs again: the PDF viewer starts in the shell instead of drawing an empty gray pane.
- b85d9bb: Name what keeps the screens on. A new `idle_holds` system call (`session.idleHolds()` in the SDK) lists the windows and applications holding idle inhibitors, and the bar's eye opens and names them. The compositor logs each change, and the input that restarts the idle clock when it was getting close to blanking or locking, naming the event and device for the browser's own input.
- 558794b: The network item stays on the bar after a lock and when the network service fails, hiding only on a machine with no network hardware. It shows a cable that iwd or wpa_supplicant cannot report, and its panel lists each wired port with its speed, addresses and gateway. `system-network` adds `interfaces`: the hardware from `/sys/class/net` and addresses from `ip`, which the compositor's wrapper now puts on `PATH`.
- 7dc458f: The night light turns off again, on schedule and from its switch.
- 508f227: A notification that comes without an icon is drawn with its app's icon, found from its `desktop-entry` hint or its app name, instead of a letter.
- 2c10391: Pressing a notification from an app that is running with no window open, such as Slack closed to its tray, starts the app again so it shows its window.
- 3a7a001: Pressing a notification raises its app's window even when the app asks with its own activation token instead of the one the press hands it, as Slack and other apps on Electron before 42 do.
- ce4b472: Site and shell notifications reach the desktop even when the compositor's notification server starts after the engine. The engine waits up to 20 seconds for it instead of falling back to Chrome's own popups.
- 61ef2b4: An application's notifications clear once you look at it: when its window gets the keyboard, or when you press any of its notifications. Slack and most Linux applications never close their own.
- e2d8a62: Sharing from Slack asks once: an app's casts started together take the one pick, instead of putting up a picker each.
- 670713c: The app chooser asks in plain words. With one application it asks "Open Claude?" beside Claude's icon ("Chromium wants to open this link in Claude."); with several, "Choose an app to open this link"; with none, "No app can open this link" and only Close. The link shows on one muted line at the bottom. `AppChooser` takes `asker`, `opened` and `address` in place of `title` and `description`.
- 3ee3ca0: PDFs, images and videos open in a browser window of the desktop by default, as links do.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- 01c092d: A window whose page shows an `alert()`, `confirm()` or `prompt()` no longer slows a workspace switch, or a window growing or shrinking. The shell waited for the paused page to draw on every frame.
- 99ff136: Keep the default log quiet. Routine compositor lines (idle holders, display reloads, casts, thread priorities, requests refused while locked) are debug, and the launcher prints its choices and the shell build's progress only on a terminal.
- 4ad0520: Screen recordings of a screen or region are scaled down to at most 4K's pixels, so a whole desk of high-density monitors records smoothly instead of at a few frames a second.
- 8007832: Screen recordings encoded on the GPU play to the end: they use constant quality instead of a fixed bitrate the GPU padded every frame up to.
- 270cf9a: Screen recordings are encoded on the GPU (AV1 or VP9 through VA-API) when it can, so a recording near 4K keeps up instead of dropping to about 15 frames a second. Without a GPU encoder they are VP8 on the CPU, as before, with the color conversion now spread over every core.
- 54cd3a0: Screen recordings of a whole monitor or the desk no longer lose frames, which broke playback until the next key frame: a frame that repeats the last frame's timestamp is moved just after it.
- 3acb12b: After a compositor crash, the new compositor launches again the clients Domicile launched that the crash took, on the same Wayland display. Qt 6.6 and later reconnect instead.
- 209873d: A menu its app repositions moves on the page, in the same frame as its new content.
- cd794f9: A native window no longer shows zoomed in while you resize it on a scaled monitor.
- 75799a0: Dragging a window's edge no longer makes its contents jitter. While an `<app>` or `<webview>` has `resizing`, the window's latest frame shows at its own size in the top left corner until the window draws at the new size, instead of being stretched to the new size and then snapping back.
- f1bfea4: Apps such as Electron's keep up better while you drag a window's edge: a window may now have three sizes it has not drawn yet, instead of one, so an app that draws several sizes at once no longer waits for each in turn.
- 79b9aea: A copy restored from the clipboard history moves to the top of it, so the history marks it as what is on the clipboard now.
- 6f85479: Apps no longer crash when a display goes away, such as a TV the desk extended onto. The compositor withdraws a removed display's `wl_output` first and frees it a few seconds later, so an app that binds it in the meantime keeps running.
- e1b6312: The engine is built on a newer Chromium, with its fixes and web platform updates.
- 0f16f99: The engine is built on a newer Chromium, with its fixes and web platform updates.
- 575e7cd: Canceling a page's screen share picker rejects `getDisplayMedia()`, rather than starting a share that ends at once.
- f8c6cc4: A desktop on a second tty or nested in another one no longer breaks the first desktop's portals, notifications or tray. A nested desktop leaves them to its host, and a second login session hands them and the graphical session back when it exits.
- b39d80e: A screen cast that may share a monitor may share a region of one too, so a browser's share picker lets you drag an area.
- 2fe9fb4: A shared screen shows the pointer over the shell's page and browser windows, not only over an app's window.
- 5ef82d2: Apps that ask to share a screen, as Slack and Discord do, can pick a window too.
- ee63a45: The top bar's sharing indicator says what is shared. It is a red "Sharing screen" pill, and its panel lists each source by name with what of it is shared: a window with its application, a screen by make and model, all screens, or part of a screen with its size. A region covering one whole screen is listed as that screen, and one covering every screen as all of them, instead of "Region". `Captured` carries a window's app id, a monitor's description, the monitor a region is on, and a new `Desk` kind.
- 93f015d: The shell's own page can open a file dialog, through the desktop's file picker, and a folder dropped on a page's folder input uploads its files.
- b2004dd: - Sharing from Slack works from Slack's own picker: our picker comes up once, and Slack's second request is canceled instead of taking the same pick.
  - A tiled window that draws at another size than it was given, such as a Slack huddle, is told its size again instead of being stretched.
- 9db9fcb: An app that holds the keyboard can pass it to another of its windows, so Slack's huddle window comes forward when a huddle starts.
- c079b22: Sharing from Slack puts up our picker once: Slack's later asks for windows during the same share are canceled.
- 22213d1: Fix Slack crashing or sharing nothing when sharing a window or the desk: a window picked earlier is no longer handed to a later share, and Slack's second, canceled capture now answers after the pick.
- 067e0c4: Smoother recordings and casts of a whole monitor or the desk: frames are paced on a steady beat instead of dropping one every few dozen, filled once when sent instead of on every engine frame, and drawn on the GPU with one read back instead of reading back and scaling each monitor on the CPU.
- 623fb41: The engine is smaller: it leaves out Chrome's own settings, New Tab page and other pages the desk never opens, WebUI code caches, and, in every language but English, the strings of Chrome's own UI. Web pages' strings stay translated.
- b241f68: A desktop that boots in a different theme from the one its shell remembered no longer stays stuck half faded in and ignoring the pointer. The compositor answers a theme capture with nothing to turn, and a wipe's hold can no longer freeze another view transition.
- 0c58b28: `pointer.warp` takes an `unlessOver` box: the engine leaves the pointer where it is while it is over that box, including over a browser window's page, which the shell cannot see. Manganese passes the newly focused window's frame, so the pointer stays put when it is already on that window.
- eb6b52a: Dragging a browser window's edge no longer holds the whole desktop to the page's pace. While a `<webview>` has the `resizing` attribute, as an `<app>` already could, the page's latest frame stretches to each new box at once instead of the desktop waiting for the page to draw at it. Manganese sets it on every browser window during a resize.
- Updated dependencies [bafd922]
- Updated dependencies [8fa9c05]
- Updated dependencies [3980a9a]
- Updated dependencies [623860a]
- Updated dependencies [a2def76]
- Updated dependencies [9d0934e]
- Updated dependencies [bb92965]
- Updated dependencies [1062efc]
- Updated dependencies [c429bd5]
- Updated dependencies [e455955]
- Updated dependencies [c03a44b]
- Updated dependencies [9fe15f8]
- Updated dependencies [f71cc09]
- Updated dependencies [ab2d2f0]
- Updated dependencies [ecd3fba]
- Updated dependencies [62a671f]
- Updated dependencies [54472b5]
- Updated dependencies [64b22f3]
- Updated dependencies [e42226f]
- Updated dependencies [75b9403]
- Updated dependencies [b49fa3a]
- Updated dependencies [6730912]
- Updated dependencies [2d2289b]
- Updated dependencies [7a29c8f]
- Updated dependencies [a113605]
- Updated dependencies [3ded272]
- Updated dependencies [d4b9da4]
- Updated dependencies [be59aae]
- Updated dependencies [9d4a876]
- Updated dependencies [10ee944]
- Updated dependencies [44d0983]
- Updated dependencies [dc90c70]
- Updated dependencies [5bdc699]
- Updated dependencies [cd02e0e]
- Updated dependencies [5e0723d]
- Updated dependencies [8946a22]
- Updated dependencies [3757596]
- Updated dependencies [1ad2756]
- Updated dependencies [93f015d]
- Updated dependencies [e781b22]
- Updated dependencies [6b2a242]
- Updated dependencies [fccc784]
- Updated dependencies [1fcf33a]
- Updated dependencies [2ce51b8]
- Updated dependencies [3146073]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [a5bff8c]
- Updated dependencies [a1f9bb9]
- Updated dependencies [341debf]
- Updated dependencies [ae7874c]
- Updated dependencies [c4fe915]
- Updated dependencies [b1041f8]
- Updated dependencies [45c846a]
- Updated dependencies [0bbe0f9]
- Updated dependencies [33444d9]
- Updated dependencies [e645e06]
- Updated dependencies [f8b1742]
- Updated dependencies [e97b6b2]
- Updated dependencies [0abccd9]
- Updated dependencies [96a82ac]
- Updated dependencies [2d0838f]
- Updated dependencies [113dabe]
- Updated dependencies [0bd0d2a]
- Updated dependencies [1971d87]
- Updated dependencies [f45bf2b]
- Updated dependencies [4096040]
- Updated dependencies [de5d134]
- Updated dependencies [6c3db42]
- Updated dependencies [e039233]
- Updated dependencies [0c58b28]
- Updated dependencies [d3847ed]
  - @domicile-desktop/app-settings@0.1.0
  - @domicile-desktop/app-history@0.0.2
  - @domicile-desktop/manganese@1.1.0
  - @domicile-desktop/shell-simple@0.0.2
  - @domicile-desktop/shell-splash@0.0.2
  - @domicile-desktop/builder@0.1.0

## 1.0.0

### Major Changes

- 2056529: The first release.

### Minor Changes

- e90c8ad: On a tty, a touchpad ignores input while a keyboard types. `domicile disable-while-typing [on|off|toggle]` turns it off and on.

### Patch Changes

- d32d8f7: A `domicile://` page can `fetch()` its own files, and only its own.
- 0bf1018: The boot splash crossfades straight into the shell instead of through a white page.
- Updated dependencies [2056529]
- Updated dependencies [0ff84ad]
- Updated dependencies [0bf1018]
  - @domicile-desktop/manganese@1.0.0
  - @domicile-desktop/builder@0.0.1
  - @domicile-desktop/shell-simple@0.0.1
  - @domicile-desktop/app-history@0.0.1
  - @domicile-desktop/app-settings@0.0.1
  - @domicile-desktop/shell-splash@0.0.1
