# @domicile-desktop/engine

## 1.0.0

### Major Changes

- e8f1f41: Extensions are switched on per profile. The Settings app's Extensions page has no switch: it shows the profiles each extension is on in, with **Choose profiles**, shows its settings while it is off, and asks which profiles a folder just loaded goes on in. The tray's menu switches an extension the config lists by a temporary change of the profile's list, until the desktop restarts. The Profiles page does the same on a read-only config, and on one it writes changes the file's list in one click; either way it shows "Changed from your config" with Reset. The SDK drops `extensions.setEnabled`; `browser.setExtensionEnabled` switches through the config where the config sets it, and `browser.changedExtensions` and `browser.resetExtension` show and end those changes.
- cb357cb: `domicile.pointer.warp(x, y, onlyOver, unlessOver)` moves the pointer only while it is over one of the `onlyOver` boxes and not over `unlessOver`; the engine checks. `onlyOver` is required. Manganese passes every other shown window's frame, so switching tabs or moving focus with the pointer over the top bar no longer warps it.

### Minor Changes

- e8f1f41: A shell makes temporary changes to the config with `domicile.config` (`setOverride`, `resetOverrides`, `overrides`), over the engine's new `changeConfig` and `configoverrides`. Each change says what the file has under it (`written`). An extension's site and file access are set in every browser profile, and one the user installs starts off in every profile, for the shell to ask where it goes on.
- 014cd90: A shell can hide a part of a site for good: `view.hideElement(selector, name)` hides what a CSS selector matches on every page of the site, `hiddenElements()` lists what is hidden and `showElement(selector)` shows it again. The engine's `site_privacy` lists each site's hidden parts and `set_site_privacy` takes `show`.
- 79d8d48: `idle.ignore_pointer_motion` blanks and locks whether or not the pointer moves: its motion holds off neither timeout and lights no dark screen. Keys, touches, clicks and scrolling still do. For a mouse that reports motion by itself. The engine says whether each input was a key, a touch, pointer motion or another use of the pointer, and reports the rest however much the pointer moves.
- 786360e: Browser windows no `<webview>` shows, or whose `<webview>` is not rendered, have their pages unloaded while the computer is short of memory, much as Chrome unloads tabs, and load again when they are shown. Shells get `isDiscarded` on a window, `browser.discard(id)` to unload one by hand, and `browser.on("memoryShort", …)` to decide themselves which go.
- 014cd90: Settings lists Chromium's flags, with a search, and changes the ones that are
  safe to change here. A locked flag says why, and the engine refuses to set it.
  
  - **Restart browser** restarts only the engine, so apps stay open.
  - An engine that keeps failing with flags chosen starts without them.
  - The control socket takes `engine_flags`, `set_engine_flag`,
    `reset_engine_flags` and `restart_engine`.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- a1ce3af: A file chooser an agent's press or key opens waits for the agent (`Domicile.fileChooser`, `Domicile.chooseFiles`), not the shell; the MCP server's `browser_choose_files` answers it.
- 8f7cffb: Extensions can group tabs (`tabs.group`, `tabs.ungroup`, `tabGroups.get`, `query`, `update`, `tabs.query({groupId})`), so Claude in Chrome runs on a desk.
- 962d6ae: The engine acts on the lists' `$redirect`, `$removeparam` and `$csp` rules, blocks a server's redirect to a blocked address, finds a tracker behind a CNAME by its canonical name, as Brave does, and keeps each list as long as its `! Expires:` says. The config's new `browser.block_in_electron_apps` blocks in Electron apps' pages too, in Standard. Carried from #2662 by lillecarl.
- 014cd90: A shell can label a page's links and controls for the keyboard, as Vimium
  does. `browser.hintTargets(id)` lists those a press would reach, in the page's
  iframes and shadow trees too, and `browser.pressTarget(id, ref, { newWindow })`
  presses one as the user's own click does.
- c76af17: The engine takes the tracking out of a link from one site to another: in
  Standard, click ids such as `fbclid`, `gclid` and `msclkid` (Brave's list);
  in Strict, the `utm_` campaign parameters too. Off keeps everything. Each
  profile's new `protections.remove_tracking_from_links`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch.
- 8b27261: `domicile open --app <module>#<fragment>` opens an app module's window at that fragment, which the app reads as `location.hash`, and `domicile-settings <page>` opens Settings on that page. The shield's Privacy settings opens Settings on the Privacy page.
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
- 0fce31c: The engine is built with Widevine: the component updater fetches Google's CDM into the profile, as Chrome's does, so DRM-protected media such as Spotify and Netflix plays.
- 34f4903: A shell lists and runs extensions' commands and menu items: `extensions.commands`, `on("commandPressed")` and `runCommand()` for `chrome.commands`, `extensions.menu()` and `runMenuItem()` for the items an extension adds to its action's menu, and `extensionItems` and `runExtensionItem()` on a page's context menu event.
- fc566f5: The engine hides cookie banners and blocks the scripts that show them, with the config's new `browser.cookie_banner_lists` (the EasyList Cookie List and uBlock Origin's cookie notices unless set), in each profile whose new `protections.hide_cookie_banners` is on, which it is unless set. A shield turns it on or off for a site or a window as `hideCookieBanners`, and Settings › Privacy has a switch for it.
- c0d8052: A `<webview>` reports how its page blocks ads and trackers and how many of its requests were blocked (`privacySite`, `blockAdsAndTrackers`, `blockAdsAndTrackersSetFor`, `blockedCount`, `domicile-site-privacy-change`), and `setBlockAdsAndTrackers(mode, "site" | "window")` changes it for the page's site, kept in its profile, or for its window until it closes.
- c18b1a0: An agent seat's pointer and keyboard reach browser windows at desk positions. The compositor sends each step to the browser as `agent_input`, which hit tests the desk point to the page under it, refuses the shell's own page, carries drags between pages, and answers `agent_input_reached`. The user's own press or key in a browser window an agent holds takes it. Manganese draws an agent's ring, name and pointer on browser windows too, and its agent pill lists the browser windows an agent uses.
- 286de9e: Settings › Privacy lists the sites whose protections the shield changed in the chosen profile, with **Turn back on** or **Remove** for each. The engine's command socket lists and sets them with `site_privacy` and `set_site_privacy`.
- bd6ceb4: The engine hides the device's details from pages, as Brave farbles them: a
  canvas's exported pixels, what an `OfflineAudioContext` renders and
  `navigator.hardwareConcurrency` come out a little off, the same way for one
  site all session and differently for each site and each start. Off reads the
  truth. Each profile's new `protections.hide_device_details`, on unless set
  `false`, turns it off, and Settings › Privacy has its switch, "Hide your
  device's details".
- 8fa0909: An Extend cast streams its own virtual monitor through viz instead of the ScreenCast portal, so its frames stay on the GPU. `engineCast` passes the monitor's output to `startCasting(id, silent, output)`, and a cast that names its output makes no portal claim. The engine waits up to 10 seconds for a new monitor to reach its screen, and a monitor that does not show in that time fails the cast with a reason.
- 014cd90: The engine's command socket takes `debug_pipe`: a connection that carries Chrome DevTools Protocol messages for the desk's browser windows, so a script such as Playwright can drive them. Private windows are left out, and the shell's page unless asked for.
- 014cd90: A shell can fill an app's login from the user's password manager:
  
  - `windows.loginForm(appId)` and `windows.fillLogin(appId, login)` find and fill the login form of a GTK or Qt app.
  - A `<webview>`'s `loginForm()` and `fillLogin(login)` do the same for an Electron app or a page.
  - A `<webview>`'s `askForLogin(request)` shows a login form for the password manager's extension to fill, and answers what it filled.
- 90e1c93: A shell's shader effect can draw an element through a mesh, a grid or instances placed by a vertex program; sample images; read array uniforms set per element; and draw as far as the screen. One whose outset holds through an animation animates on the compositor.
- 014cd90: Extensions can move a tab into a window of its own (`windows.create({tabId})`, as Vimium's `W` and Detach Tab do) and between windows (`tabs.move` with a `windowId`), without reloading its page. `chrome.windows` and `chrome.tabs` events fire as in Chrome. A browser window's `extensionWindow` is the window an extension made for it, or `null`.
- 2285afe: The engine's `chrome` runs as Node.js when `ELECTRON_RUN_AS_NODE` is set, as Electron's program does: Electron's Node, on the engine's V8, which Electron apps' main processes will run on.
- 082ddd7: The engine runs the scriptlets filter lists name with `##+js(...)`, in the page's own world before any of its scripts, from the config's new `browser.scriptlet_resources`: uBlock Origin's scriptlets unless set, built and published by CI and pinned by their sha256, and `null` runs none.
- 343876f: The engine blocks ads and trackers in every website's page, with adblock-rust and the config's `browser.block_lists` (EasyList, EasyPrivacy and uBlock Origin's filters unless set) plus the user's `browser.block_rules`. Each profile's `protections.block_ads_and_trackers` is `standard`, which blocks other sites' ads and trackers, `strict`, which blocks a site's own too and is a private profile's default, or `off`. Settings › Privacy chooses it per profile.
- 8fa0909: `domicile devtools` opens Chrome DevTools, console included, on the shell's page or a browser window's, in a browser window of its own. The agents' command is renamed `domicile call-devtools`, and agents can't drive a DevTools window.
- 8fa0909: A shell can be the desk's on-screen keyboard. `keyboard.screen()` makes the page the seat's input method and tells it the focused editor's purpose and text; `keyboard.typeOnScreen()` commits text into it, and `keyboard.tapOnScreen()` taps a named key.
- e1b32d7: `browser.block_lists` is, unless set, every list uBlock Origin turns on by default: EasyList, EasyPrivacy and uBlock Origin's filters as before, plus uBlock Origin's Privacy, Badware risks, Quick fixes and Unbreak, and Peter Lowe's list. More ad networks' popups and ads are blocked, and scam and malware sites with them.
  
  A block list's address can end in `#hosts-only`, for a list trusted only to name hosts to block: the engine reads its `||host^` rules and nothing else, not its exceptions, element rules, scriptlets, `$redirect` or `$csp`. Peter Lowe's list, a hosts list, is read that way.
  
  The engine no longer crashes on a list rule that names a uBlock Origin entity, such as `$to=amazon.*`, which uBlock Origin's Privacy and Badware risks lists hold: it asked Chromium's registry about `amazon.*` as though it were a host. Nor does it crash on one that names an IP address, as `$to=1.2.3.4` does.
- 2af23a9: The shell's page can no longer navigate away from `domicile://shell/`, or open a window. Show a site in a `<webview>`.
- 1726356: A shell can register SkSL shader effects, which `filter: domicile-shader(name, …)` and `backdrop-filter` draw over any element. viz compiles and runs them for the shell only, and drops one that hangs the GPU.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.
- 28ccc38: The lists' procedural filters (`:has-text()`, `:upward()`, `:remove()`, `:style()`) apply in a website's page, with Brave's own script in an isolated world, in Standard and Strict.
- 014cd90: A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.
  
  - `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
  - `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.
- c62c1b2: Meta+Shift+T (`reopen`) brings back the window closed last, where it was: a browser window with its history and profile (`browser.restoreClosed`, `domicile.restoreClosedBrowserWindow`), an app's window by relaunching the app. Meta+T opens the launcher.
- 2af23a9: Shells can follow the pointer: `domicile.pointer.follow(onMove)` calls `onMove` with the pointer's place, at most once per frame, until the function it returns runs. The engine sends nothing while no one follows, and only the shell can follow.
- 90e1c93: A window says where it came from: `launchedFrom` names where the launch it answered started, as `launch(argv, from)` named it, and a browser window's `opener` is the window whose page opened it. A closed window's last frame stays while its `<app>` is in the page, up to 10 seconds.
- c9c4826: The engine reads a scriptlet's `permission` from the `browser.scriptlet_resources` file and runs one that needs a trusted list only for rules from uBlock Origin's own lists, those it keys `ublock-`, such as `https://ublockorigin.github.io/uAssets/filters/filters.txt`. Other lists and `browser.block_rules` never run one.
- 7839ab1: Shells can ask where the pointer is: `domicile.pointer.position()` resolves to the pointer's place in the shell page's CSS pixels, or `undefined` when it is off the desk. The answer is right over a browser window's page too.
- 68fe399: `domicile open --agent <session> <url>` opens a new browser window held by the agent's seat, listed with `agent` so the shell opens it without the user's focus; the engine's `open_url` answers with the window's id. Manganese opens a window an agent holds in a group of its own beside the user's. `domicile list-windows` gives browser windows `focused` and `size` from the engine's new `browser_windows` command.
- 55d3d53: Each protection beside a page's ad blocking, hiding device details and removing tracking from links, turns on or off for the page's site or its window with a `<webview>`'s `setPrivacyProtection(name, on, "site" | "window")`, and reads back with `privacyProtections()` and `privacyProtectionsSetFor()`; every protection is off where ad blocking is. The engine's `site_privacy` lists a site's protections beside its mode and `set_site_privacy` takes `protections`, and Settings' Sites you changed lists and clears them.
- 014cd90: Change the keys of an extension's commands, or clear them, in Settings › Extensions or with the config's `extensions.settings.<id>.commands`: keys by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. Keys the desktop or another command holds are refused, and the command says who has them.
- aecbd9d: `domicile completions` asks the shell for placeholders only it knows: `bindKeys` takes `onComplete(args)`, which returns the words that can follow. Manganese completes its workspace names after `workspace` and `move container to workspace`.

### Patch Changes

- 7b9b939: A click on a website's notification that opens a page opens it in a window of your desktop, or in the web app's own window, not in a Chromium window you couldn't reach.
- 31a7f8a: A `<webview>`'s tooltip comes only from the frame under the pointer, as in Chrome. Entering a frame no longer shows the iframe element's `title` at a point in the frame's coordinates.
- c9c4826: A download an Electron app places, such as one Claude stages in its own folder, no longer becomes the folder the download picker opens in next.
- 28da570: The engine reads the compositor's agent input, input method, extensions and browser profiles lines with the reader generated from the protocol too, rather than with readers of their own.
- 014cd90: An async `Shell` that rejects says why, on the screen if it has drawn nothing.
  Listening for an event a namespace doesn't have names those it has.
- c7fa4cb: Apps and games hear every mouse button, so you can aim with one and fire with another, and a button no longer sticks.
- 89f0f95: The shell's page stops drawing while every screen is off: its animation frames
  no longer run, and the engine no longer flips frames to sleeping monitors.
- 0fce31c: `--use-mobile-user-agent` works on Linux: sites get "Mobile" in the user agent and `Sec-CH-UA-Mobile: ?1`, so a phone gets their mobile pages.
- 3d875c0: AFFiNE opens and creates workspaces: an Electron app can send a message port through another one.
- 3e7fdbf: The shell goes on while the screens sleep. It could stop until they woke if it was drawing as they went off.
- d90ad77: The engine logs what it gets past as warnings, not errors: GCM failing to reach its MCS endpoint while the network is down or changing, a page's WebRTC host lookup failing, and libinput's reports of a kernel's or device's fault, such as a touchpad's touch jump. libinput's client bugs stay errors.
  
  An Electron app's session finds its storage while the shell's first page is still opening, so an app started at login no longer logs "the engine named no storage path for a session: there is no shell".
- 8fa0909: A `<webview>`'s `frozen` stops its page drawing while the view keeps drawing the page's last frame, scaled with the element.
- c2231ca: A picker's anchor is in its `<webview>`'s coordinates, wherever the `<webview>` is on the desktop.
- c9c4826: A finished download leaves the desk's downloads once its file is moved, renamed or deleted.
- 9ad1ed8: A system call, a portal answer or an extension's menu that nests too deep no longer crashes the desktop, and a call whose text holds half an emoji gets its answer.
- 63f17e3: The engine tells the compositor a buffer is free only once viz's GPU is done reading it, so a copy into it no longer tears the frame viz is drawing.
- 9e97085: A desktop whose browser died before its broker answered stays black no more. Such a browser never said `disconnected`, and the compositor knew an engine's pid only from its first page, so the restarted engine's page read as the dead one's and was never joined. The engine library now names the browser it dialed (`domicile_engine_browser_pid`, from `SO_PEERCRED` on the broker socket), and the compositor compares against it from the start.
- 014cd90: Pages get `pagehide` and `unload` at a poweroff or reboot, as they do at logout.
- 8fa0909: File reads and writes, process streams, tray menu icons and audio cover art
  encode and decode base64 natively instead of one byte at a time.
- 9ad1ed8: Native windows that were open when the GPU process restarts draw again instead of staying blank.
- eaac4ab: A `browser.sites` host with a capital letter, or a path with a letter that is not ASCII, matches its site. Both were taken and never matched.
- fa5ff85: Rambox opens instead of showing an empty window: an Electron preload can call `contextBridge.executeInMainWorld`.
- 014cd90: A shell can find the element at a point of a window's page, let the user pick one with the mouse, and outline elements as the page moves.
- f221ee9: Setting a site's permission, to "ask" too, clears Chrome's count of requests left unanswered, so a site that Chrome stopped from asking asks again.
- 9ad1ed8: The desktop keeps running when the session bus goes away. Site notifications, file dialogs and screen sharing work again once the engine restarts.
- 8fa0909: The engine no longer logs as errors a page sized to nothing, a site's failed TLS handshake, or speech recognition that can't download.
- 9e97085: A copy's probe for a memory backing and a page's metrics order checks no longer log errors.
- 8fa0909: The service sandbox allows `DMA_BUF_IOCTL_SYNC`, so the Cast mirroring service survives encoding from CPU-writable NV12 GPU buffers instead of being killed by seccomp on its first frame.
- cd7e775: Bitwarden offers a page's logins as soon as it loads, not only after focus leaves the window and comes back. Extensions no longer see the shell's own window take focus.
- d3dcb84: A browser window an agent works in runs as shown on a hidden workspace, a screenshot of it is refused at once rather than timing out, the MCP server hints agents to work on a workspace the user isn't on, its batch results read a line a step, and manganese's workspace switcher dots workspaces an agent is working on.
- 13dbd28: A browser window's page runs `pagehide` and `unload` when the user logs out, for two seconds at most. Element no longer says it is open in another window after a quick log out and in.
- 670090f: The block lists are fetched as soon as the network is up, and a list that has never been fetched is tried again after a minute, not an hour.
- 014cd90: An extension from the Web Store that you uninstall while your other browser profiles are still installing it no longer comes back into every profile.
- 8fa0909: With `--video-capture-use-gpu-memory-buffer`, a camera's MJPEG decodes on the GPU straight into the frame's NV12 GPU buffer, instead of with libyuv into its mapping.
- 9ad1ed8: A window that moves a subsurface under another one, or a page that embeds a window as it reloads, no longer crashes the browser.
- 9ad1ed8: A website that removes or hides a date or color input as it hears the picked value no longer crashes, and a page that goes away with its `<datalist>` list open is freed.
- 6de2f46: An extension that signs you in through a website, as many do with Google or GitHub, shows the sign-in page in a window of your desktop, with its address, not in a Chromium window you couldn't reach.
- 9ad1ed8: A shell survives framing an SVG or XML file of its own and replacing a shader effect the GPU just lost, and an `<app>` given a new `app-id` shows that window even when the one before never connected.
- aaea8da: Meta+drag moves a window and Meta+right-drag resizes it even when the button is pressed together with Meta or just after it. A press made with Meta held, and its drag and release, now reach the shell's page over a `<webview>` instead of the page in it.
- 014cd90: An Electron app that sends or reads thousands of messages without a pause no longer holds the browser's network thread, or risks overflowing its stack.
- 9ad1ed8: An agent's clipboard goes with it, even when a page it used stays open.
- 9e97085: Ad blocking no longer holds its filter lists' text in memory once the blocker is built: about 5 MiB less in the engine's browser process with EasyList and uBlock Origin's lists.
- 2dcbdf4: An Electron window whose preload is an ES module, such as Muffon's, gets `electron`'s names from `import { contextBridge } from "electron"`.
- 9ad1ed8: A window drawn away from its monitor's corner can use a display plane of its own.
- 8be666d: `Page.reload` from `chrome.debugger` on a desk tab reloads the tab. Chrome's
  reloads a guest's embedder, which for a desk tab is the shell.
- ca4f635: An Electron app's native modules load and run on the engine's program run as Node: it exports Node's API, as Electron's does, and Node's calls into a module pass the official build's cfi-icall.
- 05b7917: `chrome.debugger` stays attached to a desk tab as the tab navigates. Chrome
  checks the attach again for the new page before it is the tab's primary one,
  and that check walked up into the shell and detached the debugger.
- 9ad1ed8: An Electron app or its page can no longer crash the desktop with a deeply nested message, an empty cursor, `clearData` of only its cookies or downloads, `setCodeCachePath` on a session in memory, a DevTools answer from a deeply nested page, or a DevTools `Browser` method other than `Browser.getVersion`.
- aaea8da: The user takes a window from an agent only by using it: a click, a touch, or a key the window gets. Focus passing over it, as Alt-Tab's does, the shell's own shortcuts, and the pointer moving or scrolling over it leave it with the agent.
- bec6046: A container query that was unknown while its container had no size is evaluated again when the root font size or the viewport changes. Before, its cached result could go stale, and engine builds with expensive DCHECKs stopped on `container_query_evaluator.cc`'s unit flags check.
- 8635664: The compositor names and draws the desk's applications for a shell: `domicile.apps.names(ids)` names app IDs by their desktop entries, as notifications do, `domicile.apps.icons(names, { contexts, size, theme })` finds icons by name as `data:` URLs with the lookup the tray and notifications use, and `domicile.apps.terminal()` names the terminal the desk's config sets.
  
  `@domicile-desktop/system-apps` no longer reads icon themes or the desk's environment: `data-dirs` and `terminal` are gone, `appIcons` and `themedIcons` take no data directories and ask for the names wanted together in one call, and `describeApps` names apps by `domicile.apps.names`, so an app with no entry is drawn by the icon its id names. A shell's `DialogDesktop` now needs `apps.names`, `apps.icons` and `apps.terminal`. A tray item whose icon has no plain version falls back to its `-symbolic` one.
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
- 014cd90: You can drag from a page right after an agent clicked in it.
- e0eea8b: An extension switched back on while it reloads comes back on, and a hidden page draws its new colors however long a busy page takes. A `<webview>` logs whether each new surface it embeds waits for its page, and how long its tooltip waited. A keystroke-to-pixel run starts once the engine takes the window's frame, even with no commit after it.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 0fce31c: An Electron app hears when its page takes or loses the keyboard, so `BrowserWindow.isFocused()` holds, `focus` and `blur` fire, and Claude Desktop no longer takes its tab back after the user picks another.
- 5f2ae3a: `tabs.remove` on a desk resolves once the tab is gone, `tabs.captureVisibleTab` answers for an idle desk tab, and an extension's download with `saveAs: false` saves without asking.
- 1106e15: "Copy link address" and the like from an agent's right-click go to the agent's clipboard.
- adf32ec: Text you copy from a web page keeps its links, tables and formatting when you paste it into another page.
- 5bd6da6: A page the shell loads before the compositor's browser profiles reach the engine is blocked as any other: its requests wait for the config's block lists.
- 2af23a9: `browser.pressTarget` presses nothing once the page or iframe its `ref` came from shows another document, and `view.loginForm()` finds no form in another site's frame that has no https address. A script connected through `domicile debug-pipe` can no longer turn off certificate checks.
- 9ad1ed8: An extension you uninstall while no private window is open no longer comes back into every profile with the next one.
- c9c4826: Input from every device reaches the desktop in the order it happened: Meta pressed just before a mouse button comes first, so Meta+drag reaches the shell.
- 9ad1ed8: A window whose graphics buffer the GPU cannot import no longer blanks the browser and every other window.
- 6d0211c: A window moved to another browser profile by a link to a download loads its old page again there. It was left blank.
- 89f0f95: A window whose client declares it opaque (`wl_surface.set_opaque_region`), as
  terminals do, is drawn opaque though its buffer has alpha, so the page under it
  is not drawn again each time it changes.
- 9ad1ed8: A compromised website can no longer read the files in your home directory through the desktop's own URLs.
- c0ef8aa: An Electron app's menu bar, popup menus and message boxes go to the engine as lines its schema names, so the engine reads them with the generated reader rather than a parser of its own. The wire's C++ generator now declares ahead a struct that a list in it holds, as a menu entry holds its submenu.
- 014cd90: When an Electron app's page or window goes, its unanswered `invoke` and `sendSync` calls end with it instead of staying in memory until the app exits. A window that closes also takes its permission, sign-in and certificate questions with it.
- ec69bfd: An agent's keys in a browser window are the page's alone: the shell no longer hears them as the user's, so they no longer move the user's keyboard into the agent's window, and they run no desk, browser or extension shortcut.
- cf06eb3: The engine downloads only the components a page needs (Widevine, certificate revocation and transparency, origin trials, the autoplay list, hyphenation, Screen AI), never downloads Chrome's on-device AI models, never asks Google for the time or whether AI Mode is offered, and opens no connection to the search engine before a search.
- 9ad1ed8: Closing a page while its popup is resizing no longer risks a crash.
- 39ab528: An Electron app's sign-in and certificate questions, and its answers, go both ways as lines the wire's schema names. A certificate travels as its chain, leaf first, and electron-host nests it into Electron's `issuerCert` for the app.
- 014cd90: On a system that lets a program open few files, the graphics buffers the browser keeps for windows can no longer use them all up. They take at most a quarter.
- e687b71: `tabs.detectLanguage`, which Ghostery calls, fails with `not supported on a Domicile desk`.
- 014cd90: A screen cast or recording goes on when the desktop falls back to drawing without the GPU, instead of stopping dead or taking the desktop down with it.
- b9886ea: A request `navigator.sendBeacon` or an `<a ping>` makes is checked as `$ping`, so the lists' rules for tracking endpoints match it.
- 0390600: The engine's desktop event names and their `on<name>` handlers are written out rather than generated by a macro, so the security gate reads each one as it is. Nothing changes for pages.
- 9e97085: A desk that wakes after every screen went off (a lid shut, a monitor switched) takes keys at once again: the lock screen's passphrase field no longer needs a click first.
- f1f12a6: An Electron app's permission request handler and downloads go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too.
- 2af23a9: An Electron window with Node.js in its page no longer crashes as its preload uses `import()` or `import.meta`, as Signal's does, or as it closes with a file watch open, as Joplin's does.
- 34f4903: An extension's key pressed in a page runs its command in that page's browser profile, as in Chrome, and the page does not get it. A shell that listens for `extensioncommandpressed` runs it instead.
- e66610b: A private browser profile loads with its first private page, not at startup, so a desk that opens none saves the memory a loaded profile holds.
- 40a7dab: A frame sink not yet under a display no longer logs a begin frame stall at startup. A starved frame sink says when it recovers, and viz says when its begin frame timer ran a second or more late.
- 014cd90: More popular Electron apps run on the desktop's engine. Preloads get the modules and globals Electron gives them, `webUtils.getPathForFile` and `webFrame.executeJavaScript`; a page with Node gets `shell`, `clipboard` and its session's preloads; `webSecurity: false` and a page's reads from files work as in Electron; IPC carries what a structured clone does; a message box can show before any window; a page's web notifications show; and known apps' schemes register from the first start.
- ed82ea5: A shader effect's arrays reach it while its filter animates on the compositor. The engine kept each `update` made during such an animation from the compositor until something else changed, so the example shell's cloth close effect only faded.
- 9ad1ed8: Looking for a shell's private areas no longer waits forever on a shell that does not answer.
- 9ad1ed8: A website, a filter list or an extension can no longer crash or stall the desktop with malformed requests, repeated sign-in prompts, endless popups or deeply nested input.
- 93b10e5: `chrome.permissions.request` asks the user through the shell, as an `extension-permissions` prompt that names each permission, instead of failing with "Could not find an active window." Nothing but the shell's yes gives one, also for a permission Chrome gives without asking, and a locked desk gives none.
- 987c8af: The engine's checks run it on flake.lock's glibc: `.#full` sets `NIX_LD`, and Chromium's nix-shell takes flake.lock's nixpkgs, not the host's flake registry.
- 1ddb092: An extension that opens its own settings page opens it as a browser window, not out of sight.
- 850ae99: On a desk whose page is on a monitor other than the first, the engine knows where the pointer is. It was off by the monitor's place, which drew it in the wrong place in casts and recordings, and misled `pointerPosition` and `watchPointer`, pointer warps, and an agent's check for the window you are using.
- 8fa0909: A desk presenter's compositor takes its display's refresh as its vsync interval. A display without presentation feedback, such as a cast's virtual monitor, draws at its own refresh instead of viz's 60 Hz default.
- 9e97085: A page's visits and input count toward its site's engagement, as in Chrome's tabs, so Chrome no longer revokes the notification permission of a site you use that notifies often.
- 014cd90: With Web Bluetooth switched on, a page that asks for a device is offered those in range while the adapter is on.
- a600e5f: An agent's press on a fullscreen button in a window the user is not in is refused instead of crashing the engine.
- 8fa0909: `domicile devtools` sends `Input.synthesizeTapGesture` and `Input.synthesizeScrollGesture`, so an agent or a test can tap and swipe a page made for fingers.
- 58cb654: An Electron app whose window's own page has ended its process still hears the window resized, so Claude desktop's chat fits its window.
- 53ced25: A hidden page draws its new colors when the desktop's theme turns, so it is not shown in the old theme first.
- 71a8f67: Meta pressed an instant before a mouse button reaches the desktop first even when libinput reads the two in separate dispatches, so Meta+drag reaches the shell every time.
- ac6ac7e: `domicile.files.search` answers when the compositor restarts while it searches.
- 2af23a9: A page can be dark, go fullscreen or start WebXR in a window another page opened before the shell draws it. Each crashed the engine.
- d64da20: A browser window that slides, as in a workspace switch, keeps its page's place until the slide ends, so the page does not redraw every frame of the slide.
- 05ec2b0: An Electron app's `session.setCodeCachePath` moves its session's code cache instead of crashing the engine.
- 8fa0909: A page that is not a site, such as an app module's `domicile://` page, sees the id and name of each camera and microphone the shell let it capture.
- ef29639: When viz finds no image to draw for a window, the engine logs which image it was, whether viz waited for it, and when the GPU process made or destroyed it.
- 7e55522: An Electron app's page input, sound, menu-shortcut and user-agent requests, and what the engine says of its page (console messages, preload errors, cursors, held keys and mouse events, input events and the rest), go both ways as lines the wire's schema names. The engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator gives each struct a member-by-member `==`.
- 27356f5: A native module's work queued on libuv (NAN's AsyncWorker, for one) no longer crashes the official engine's program run as Node. Nor does `process.report.getReport()`, which detect-libc calls to pick a native module's build.
- 469d0c3: The history keeps the pages visited in the last 10 seconds before a logout or a shutdown.
- 34f4903: An extension's item in a page's context menu runs only while that page is shown, so it never gives the extension access to a page opened after.
- 9ad1ed8: An extension allowed on a site such as an IPv6 address no longer crashes the desktop when a browser profile loads.
- 014cd90: When an agent leaves a page's file chooser unanswered, your own press in the page or the agent going cancels it, so the page's upload button works again.
- aaea8da: An Electron app's `win.focus()` or `webContents.focus()` asked before it heard
  it lost the keyboard is refused, so Claude Desktop stops taking its window back
  from a tab the user just picked in its group.
- 32a156e: A shell can focus a field as a page takes the focus, from the event that says so. The field looked active without being focused.
- 95fe4fe: `tabs.group` on a desk answers group ids from 1, as Chrome does: Claude in
  Chrome took the first group's id, 0, as a failure.
- 8fa0909: A USB camera's MJPEG decodes in the GPU process with VA-API on desktop Linux, through ChromeOS's MjpegDecodeAccelerator path, instead of with libyuv in the video capture service. `--disable-features=AcceleratedMjpegDecodeLinux` turns it off.
- 5b2fe37: Extensions hear `webNavigation.onCreatedNavigationTarget` when a page opens a window or the user middle-clicks a link.
- 014cd90: An Electron app's protocol handler that streams faster than its page reads no longer fills the desktop's memory: the load fails once more than 1 GiB waits, and the log says why.
- 057f23c: `chrome.debugger` attaches to a desk tab as to a Chrome tab. Chrome's checks
  walked up into the shell that embeds the tab and refused every one, so Claude
  in Chrome could not take screenshots, click, type or run script.
- 014cd90: A touchpad turned off in the middle of a scroll scrolls again on the first try when it is turned back on.
- 014cd90: A `<webview>` whose own frame a page navigates as it opens stays without its page, and the browser keeps running.
- cc62284: The engine's `presented_timed` callback adds when viz started the draw that showed a window's frame and when its swap ended. `guard-latency` asserts the commit-to-draw time, which leaves out the nested host's own frame.
- 76ee65e: A site's Open and Save pickers start in your home folder, not the one above it.
- 3d109a5: A page that goes while its `<select>` list is open no longer ends the engine. An extension's popup that closed itself with a list open did.
- 40fec90: A site that asks to read and write a file or folder asks once, and gets both when the user allows it.
- 2af23a9: A window gets only the key events the browser dispatches.
- 9e97085: Sound and video start at once while a cast to a TV captures the desk's sound. The engine's audio thread waited for PulseAudio to wake it after listing the sinks to mute, which could take minutes, and every page's playback waited behind it.
- 2af23a9: An Electron page with Node.js compiles WebAssembly whatever its Content Security Policy says, and requires `electron/main`, as in Electron. Session's page needs both.
- 9ad1ed8: A monitor on a dock redraws all of its screen after it skips frames, and a night light change is not lost with them.
- 59ced81: A window a page opens starts in the page's browser profile, whatever its site.
- 088a538: Closing a browser window again while its page's `beforeunload` question is up keeps the window until the question is answered. Half a second after the first close, a second one closed the window and lost what was in it.
- 014cd90: The GPU process keeps its seccomp filter when the graphics driver has threads of its own, as AMD's does.
- 9ad1ed8: A window whose graphics buffer starts partway into its memory is drawn.
- 0c34070: Undocking no longer logs `Failed to commit properties for page flip` as an error (now a Displays debug line): it was the GPU turning off an unplugged monitor's planes, which the kernel refuses and the next step does anyway.
- 3e77515: A tab an extension opens with `tabs.create` is the active tab when the call answers, unless it passes `active: false`, so an extension that then asks for the window's focus, as AdGuard does, brings the new tab forward and not the old one.
- f01ffd4: A browser window a shell opens and focuses gets the keyboard on a busy desk too. If the shell heard late that it had the focus, it took the keyboard back from the page until a click.
- 014cd90: A page no longer lists a cast's sound as a microphone, "Screen cast sound", which a call could switch to when a share started, muting the person sharing.
- 5293fc3: `chrome.windows.onFocusChanged` names the window whose page took focus.
- 503644f: What an Electron app's page sends as it reloads or goes to another page (`pagehide`, `unload`, Node.js's `exit`) reaches the app. A `<webview>`'s `askForLogin()` settles when its page is stopped or crashes.
- 89f0f95: The engine tests each modeset before committing it, which gives its scanout
  buffers the display plane's preferred tiled modifier instead of linear ones:
  compositing into them takes a fraction of the GPU time.
- 0c61d96: The Electron socket's window and navigation lines come from one schema in app-host-electron: its request types and event parsers, and the engine's reader and writer of the same lines, are generated from it rather than each side keeping its own copy. A request with a missing field is refused with the path of what is missing.
- 7774893: A STUN server that refuses a binding request is logged as a warning, not an error. The engine can now patch deps Chromium checks out on its own, such as WebRTC, from `platform/core/engine/deps/`.
- 014cd90: An HDR display keeps its colors when another monitor is plugged in or the displays are read again, and turning HDR off puts the monitor back in SDR.
- 014cd90: The browser keeps running when it cannot listen for a restarted compositor, and tries again each second.
- 2af23a9: An Electron app that asks for a zoom, search, preconnect, input event or
  partition out of range no longer crashes the engine, and a slow list of cameras
  is waited on for 2 seconds rather than 10.
- 014cd90: A second finger or another mouse button no longer moves or drops what is being dragged.
- 2af23a9: A shell's fetch with the user's cookies no longer stops an engine built with checks. An answer may be 5 MiB, down from 8.
- d352f04: An agent's screenshot and `domicile screenshot --hide-private` black out only the private window, not everything from the screen's top left corner to its address bar. What an element marked `data-domicile-private` hides with `clip-path: inset(50%)`, as component libraries hide a form's input, covers nothing.
- 8fa0909: A VA-API encoder takes shared-memory frames where the GPU cannot allocate the mappable NV12 frames the encoder asks for, as on Haswell with stock Mesa crocus, and uploads NV12 from shared memory. A Cast to a TV from such a machine sends video.
- 014cd90: Coming back from another console redraws the whole screen on panels and docks that update only what changed.
- 28da570: The engine writes its own lines to the compositor with a writer generated from the compositor's protocol, and a check fails a line read or written by hand where the generated code has it.
- 9ad1ed8: A page that locks the keyboard in a nested desktop no longer ends the desktop.
- 3838b39: `pressesAccelerator` and `acceleratedBy` match a letter, digit or punctuation
  key by what the keyboard layout types, as Chromium does, so Dvorak's Ctrl+F is
  the key marked F. A non-Latin layout's key still matches by its place on a US
  keyboard.
- e76ab78: A shell that focuses a `<webview>` gives the keyboard back to the frame of the page that had it. The browser focused the main frame, so an editor in a frame lost its caret.
- dbe7447: An image dragged from a page into another page, such as another browser window or an Electron app's window, drops as an image file, not only its link.
- ac29dfb: A link opened in a new window loads as the page's, as in Chrome, not as if you had typed its address.
- 1006976: A window frame held for its fence or while viz is behind draws the subsurfaces committed with it, not ones set for a later commit.
- 014cd90: A busy shell that gives a browser window the focus right after a click can still focus its own fields. The engine no longer follows a focus change older than the shell's own.
- 014cd90: A logout that signals every process at once ends the engine cleanly, so the next login does not count a crash or lose the last page data.
- 9ad1ed8: Closing a window after the GPU crashed its way into software drawing no longer crashes the browser.
- 9ad1ed8: A camera with odd-sized frames, or an unusual Mesa driver path, no longer crashes the GPU process.
- 8fa0909: On Ozone-DRM the browser answers whether a CPU-mappable NV12 buffer can be allocated, from GBM on the card's render node, and the GPU process skips its own probe. `--enable-native-gpu-memory-buffers` no longer hangs the GPU process at start-up.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- 2af23a9: A crashed page drawn in another `<webview>` still says it crashed, instead of coming back blank.
- cd7e775: The engine no longer logs errors for an rtkit request on a thread that already ended, or a page's WebRTC TCP socket dropped by the network after a resume, and logs hiding the pointer once per change.
- c69ff2c: An app module may show pages in a `<webview>`, as the shell does, in storage of its own, but never use `<app>` or `canvas.embedExternalSurface()`, which stay the shell's. A site in a `<webview>`, the shell's or an app's, can't nest a `<webview>`. Guards say so.
- 8fa0909: Under low memory the kernel kills pages before the shell: the shell's renderer takes the browser's own `oom_score_adj`, and pages keep Chrome's 300.
- 9ad1ed8: A window that keeps moving its subsurfaces while the display sleeps no longer piles up frames.
- 40a7dab: A `<webview>`'s `favicon` off the web, such as an extension page's, is a PNG `data:` URL, so the shell can draw it.
- 04f0017: Restarting the session bus, as `systemctl --user restart dbus` does, no longer ends the desktop once a key was pressed. On a computer with dconf, the engine's GLib connection to the bus ended it.
- 69ba10f: What a page sends as you leave it is checked as that page's request, in its own mode, and is not counted on the next page.
- 773d9a8: Clicking on the overview, a dialog or a screenshot's markup over an agent's window no longer pauses the agent.
- c0977fe: An Electron app's `webFrame.setZoomLevel` and `setZoomFactor` zoom its page, as Electron's do, so Ctrl+= and Ctrl+- work in VS Code. They only kept the number.
- fafd645: A `<webview>`'s login form is found and filled when its fields are in a web component's shadow tree.
- e8b1947: The latency run counts a commit that came within an eighth of a frame of the key as its answer when the probe pixel changes after it with no commit since. kitty 0.51 answers that fast, and every such round was dropped as moved before the answer.
- 9ad1ed8: A touchpad gesture and an edge swipe at the same time no longer crash the desktop: the second one takes over.
- 014cd90: `domicile focus-window <id>` focuses browser windows, and `domicile key|type --window <id>` types into them once the keyboard is there. Both took only native windows.
- e011b27: An Electron app's page calls, and the results and DevTools events that answer them, go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator carries a JSON object open to any key as a `base::DictValue`.
- 014cd90: Changing a monitor's scale no longer restarts the desktop on an engine with checks on.
- 0fce31c: A touchscreen that reports only multitouch position axes, as the Fairphone 4's does, is read as a touchscreen, so its touches reach the desk.
- 2af23a9: On a console, Caps Lock works in pages and browser windows, and lights its key.
- 985afe5: A `<webview>`'s login form takes its username from the password's own form, and never from a search box.
- 8fa0909: A monitor unplugged on a tty leaves the display list before new or changed monitors are added, so the compositor never advertises an output with no name.
- ee26dd2: The engine's and the SDK's lists of cursor shapes, display rotations and themes are generated from the compositor's protocol, so none can drift from the others.
- 24f66a6: Domicile's D-Bus names are under `com.domicile_desktop`: Miracast is `com.domicile_desktop.Miracast1` (was `net.domicile.Miracast1`) and the screen-cast picker is `com.domicile_desktop.ScreenCast` (was `org.domicile.ScreenCast`).
- 24a90e5: A window the page does not draw, such as a background tab, keeps its frame rate while a cast shows it. Viz throttled its undrawn frames to a second apart.
- 741ab35: A picture or frame ad blocking stops takes no room on the page, where it left a blank box or a broken picture.
- a77e445: Fingerprinting protection now always changes a canvas a page reads back, however little of it is drawn. Before, it picked pixels from the whole canvas and skipped clear ones, so a mostly clear canvas came back unchanged for about one site in thirty.
- 8acbb65: Edits go to a named frame rather than the focused one, so they land while a menu the shell draws has focus: an Electron app's `replaceMisspelling`, `replace` and Edit commands go to its page's last focused frame, and a `<webview>` context menu's edits to the frame it was over. A spelling suggestion chosen from an app's own context menu replaces the word, and its menu bar's Edit commands edit the page.
- 6ddb9de: `tabs.create` opens a tab when an extension passes `index`, `openerTabId`, `pinned` or `splitWithTabId`, which the shell decides, and a blank one when it passes no `url`. `tabs.update` ignores `pinned`, `openerTabId` and `autoDiscardable` the same way.
- 2af23a9: An Electron app's sandboxed window with `contextIsolation: false` opens, as Figma for Linux's does. Its preload runs in its page's own world, as Electron runs it.
- 652c81c: An agent's copy in a browser window goes to its own clipboard, so the user's paste never gets it.
- 2af23a9: Pressing the mouse on an app window that goes away at that moment no longer ends the desktop.
- eda66f0: OpenCode reaches its own server: an Electron app's `webRequest` listeners hear which frame each request comes from.
- 014cd90: The shell hears a page's title, icon and description at most every 50 ms, and always the last ones. An app's window title and an extension's action are sent the same way. Descriptions and tooltips are cut to 4096 bytes.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- 014cd90: An app that makes calls faster than the compositor reads them no longer grows the engine's memory without limit; past 64 MiB waiting, its calls fail.
- e3387a0: The engine no longer loads Chrome's Gemini in Chrome and Contextual Tasks extensions. Each one started a background process of about 30 MiB in every browser profile whenever a page opened, and a desk has neither feature.
- 014cd90: `getUserMedia()` with `chromeMediaSource: "desktop"` opens the screen picker only for an Electron app, or for a source the user picked through an extension, as in Chrome. `getDisplayMedia()` is unchanged.
- 8444ede: Loading an unpacked extension again, as the Settings app's **Load unpacked folder** does, reloads it in every browser profile that has it.
- 014cd90: Electron apps that use what Node 25 and 26 removed (`buffer.SlowBuffer`, `fs.R_OK` and the like, and the `_stream_*` modules) no longer stop as they start.
- 014cd90: An Electron window with Node.js in its page can reload, go to another page and close without its page crashing.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- 9ad1ed8: The screens light again after a GPU process crash or a console switch that logind first refused.
- 06f9b98: A page whose best icon does not load shows the next best one it links, where it showed none.
- 014cd90: A GPU process that crashes while the desktop comes back from another console no longer leaves the screens dark until the next switch.
- bf2bb87: What the engine says of an Electron app's sessions (session call results, cookie changes, preconnects, service worker changes, loaded dictionaries and GPU updates) are lines the wire's schema names, so every line the engine sends an Electron app now is. A service worker's changes come as `service_worker_running_status`, `service_worker_registration_completed` and `service_worker_console_message` rather than one `service_worker` line. electron-host checks the cookies `cookies.get` gives against the schema. The zod generator reads an `int64` integer.
- 5788eb0: A frame never begins for a vsync that has not happened yet.
- 9e97085: A link to another host of a page's own site that no site routes, such as a pinned site's sign-in page, keeps the page in its browser profile.
- 555d582: Clicking the shell after a page had focus leaves the focus in the shell: the page no longer takes it back a moment later, which shut a bar panel the click opened.
- 04e0e64: An Electron app's protocol handlers and `session.webRequest` listeners go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. A protocol answer the schema refuses still fails the page's request it names.
- 9091390: What an Electron app's page sends on a message port is only ever data: a page can no longer name another port in it, such as its preload's own.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- bb53ecb: A shortcut you hold down, such as Meta+M to dictate, no longer types its letter into a browser window or Electron app.
- cd7e775: An iframe from another site flashes white less often as it navigates or goes away. Its renderer now stays for a second after its frame, so the images its last frame shows are there if the engine draws that frame again.
- 36cfecc: An Electron app that starts with the desktop waits for the shell's page instead of having its first window refused.
- ff8cb3b: Num Lock works in web pages and the desktop's own text fields when you log in to Domicile directly, so the number pad types digits.
- 9e97085: A menu an agent opens in a window you can't see, such as a dropdown on another workspace, no longer shows on your screen. Shells mark such a page `<webview unseen>`, and the engine draws none of its popups.
- c0977fe: An agent's keyboard in a page no longer keeps the screens on, so a locked desktop goes dark with one still in it.
- 014cd90: An input method always knows the text field that has focus, not the one before it.
- d567bfb: A page's notifications close when the compositor that showed them goes, so it hears `close` and `registration.getNotifications()` no longer gives them.
- 2712268: An agent's `screenshot` blacks out all a `data-domicile-private` mark draws,
  its descendants, shadows and outlines included, so a private tab's profile dot
  no longer peeks out, and no longer blacks out a mark that isn't drawn, such as
  a tooltip mounted unseen in the corner.
- aaea8da: A `<select>` an agent opens in a browser window no longer grabs the user's pointer and keyboard: the user's next click goes where they clicked, instead of only closing the agent's list and focusing its window, and the agent's list stays open for it.
- b7e79a5: An Electron preload's `webFrame.executeJavaScript` runs its script at once, as Electron does, so what the preload awaits runs before the page's own scripts. Vesktop needs that to load Vencord.
- 9ad1ed8: Removing a browser profile from the config closes its windows, extension popups and private pages instead of crashing the desktop, and its private browsing data goes at once.
- 014cd90: The desktop starts up to a second sooner on machines whose graphics driver keeps a thread of its own, such as AMD's. The GPU process waited that second for the thread to leave.
- 62edc3c: An Electron app's page can no longer stop an engine built with checks by loading from a server whose cookies, certificate names, download headers or status text aren't UTF-8. Neither can the app with a mouse wheel in `webContents.sendInputEvent`, `session.clearStorageData` for a URL without an origin, or `session.clearData` for more than ten.
- c0977fe: A download, or a link for another app, that opens in a new window no longer gets lost, and leaves no empty window behind.
- 0ad340d: A tab an extension opens with `tabs.create` opens in its profile's own storage, not the focused app's partition, so its content scripts run there.
- 8fa0909: A headless desk's injected pointer lands where the display layout puts it, so a click reaches the right screen when a profile places or scales virtual monitors.
- ea02d7a: An Electron app's `executeJavaScript` no longer fails when the script gives `undefined`, as one that only sets something does.
- 737aee0: The sandbox finds a program on the startup PATH itself, skipping relative folders, from the file's own mode and `fs.constants` as they were at start, and the console spy for tests needs no handle on `console`, so neither hands a host object on. The Electron host's hand-offs of host power to the app (the `node:module` copy with `registerHooks`, `original-fs`, `process`'s members and its uncaught-error listeners) each live in `host-hand-offs.ts` and do nothing else, the sandbox reads the host's globals in `host-globals.ts` alone, the procedural cosmetic filters read the page's window as `window`, and test support adds `onElement` for a patched element method that hands on no `this`.
- aaea8da: A window drawn in shared memory reaches the screen only once the compositor's
  copy of it is done, and its buffer goes back for the next copy only once the
  screen was drawn from it, so it never shows parts of two frames at once.
- 014cd90: An Electron app that streams a file or video to its page through its own protocol sends it as fast as the page reads it, and stops when the page leaves. It used to send everything at once, which the engine kept in memory, and went on after the page left.
- 1aa43b9: Pages animate at the display's full refresh rate on a GPU without vblank interrupts, such as virtio-gpu or simpledrm.
- c5808f6: An Electron window with Node.js in its page no longer crashes as its code runs `eval()` or `new Function()` inside a `node:vm` context, and WebAssembly compiles there too.
- 9ad1ed8: A page that changes scale across monitors of different densities no longer crashes.
- 014cd90: An image, a link or text dragged from a page drops into native windows, such as ChatGPT's own app.
- 014cd90: Touch works in a page after dragging something out of it with a finger.
- f9449f1: A keybinding fires from every key that types its keysym, not only the lowest one, so `XF86AudioPlay` also answers a headset's play button, such as AirPods'. `shell_config`'s `keys` maps each keysym to every key it is on, lowest first.
- 2bbf3ad: The engine is built on Chromium 162.0.8242.0.
- c0977fe: A Google Cast TV that extends the desktop shows the pointer. The engine captures the TV's own window, which hears no mouse events, so it now draws the desk's pointer into the cast, and keeps it there while it is still.
- 6aff2e6: Clicking while you compose Japanese, Chinese or Korean no longer types the same text again.
- 014cd90: "Page isn't responding" goes away when you navigate away from the page or its process ends.
- 014cd90: Unplugging or resizing a monitor less dense than another no longer restarts the desktop.
- 014cd90: A shell focusing one browser window, then another, keeps focus on the second. The engine no longer tells the shell back about the first, late.
- 9ad1ed8: A virtual machine's pointer that is unplugged while a button is held lets go of it.
- 014cd90: A page's favicon that is not a web address is read at up to 128 pixels a side.
- abaae39: The engine reads the compositor's lines with a reader generated from the compositor's protocol, so the two cannot disagree on a line's shape. A malformed line is now dropped whole and logged, where one bad entry in a list used to be skipped quietly.
- 9ad1ed8: A window that draws faster than the screen no longer keeps stale pixels where a skipped frame changed it.
- 3e5a295: An Electron app's session calls (cookies, storage, caches, the user agent, DNS and shared dictionaries) go to the engine as lines the wire's schema names, read with the generated reader, and electron-host's type for them is generated. The C++ wire generator reads and writes a tagged union flattened into a line, as a session call's `method` is.
- 9e1a1df: A checked engine keeps running when a page's `<select>` list closes.
- 9ad1ed8: A `<webview>` that is moved, removed or given a new page while a menu, setting or question about its old page is open throws or rejects with `InvalidStateError` instead of ending the desktop or never answering, and keeps its page through `moveBefore()`.
- 3de1af4: What an Electron app's page sends as it leaves comes from that page. `senderFrame` named the page that replaced it, so an app that checks who sent a message trusted the wrong site.
- 2af23a9: Extensions no longer see Electron apps' downloads or navigate an app's window, and `tabs.create` answers when the site opens in another browser profile. An agent can read a page whose text ends in half an emoji.
- 014cd90: A page that changes site as its window moves to another monitor, or as the shell reloads, no longer ends the desktop.
- 9ad1ed8: An extension you uninstall and install again starts off in each profile until you say where to turn it on.
- 9ad1ed8: An Electron app keeps running when a message holds half an emoji or its preload's `loaded` listener throws, its preload runs on plain `http:` pages, and what its `protocol.handle` streams reaches the page intact.
- 190abc2: A two-finger scroll on a tty moves a page, and flicks it, as far and as fast as Chrome on Wayland.
- 1120c8f: Obsidian opens instead of showing an empty window: an Electron page with Node can add to its `electron` module, as it can in Electron.
- 9e97085: A finished download leaves the desk's downloads as soon as its file is moved or deleted, not once the browser is idle.
- 6f329a1: Every press on a link for an application, such as `mailto:`, opens it. Only a page's first one did, until the user pressed something of the shell's.
- e468fdb: A page that shares an Electron app's window it picked shares the window with its views, as the desktop casts it, rather than its page alone as a tab.
- 014cd90: An Electron app that hangs no longer fills the desktop's memory with its pages' events: the engine closes its connection, which ends the app, once more than 1 GiB waits for it, and logs why.
- 34cb77e: Agents' browser tools wait for pages to load: `open` answers once its page
  loads, with the window's id and title, and `browser_navigate`,
  `browser_snapshot` and the read after an act, in a `batch` too, wait for the
  page. `close_window` and `domicile close-window` close browser windows,
  `browser_type` fills date and time fields, and `browser_snapshot` reads on past
  its 1,500-element cut with `from`, or one part with `ref`. The engine's
  `devtools` adds `Domicile.loading` and `Domicile.close`.
- 8fa0909: A page an agent typed in is the extensions' active tab as soon as you click into it, so Bitwarden offers its logins there too.
- 014cd90: Browser and app windows say which renderer process their page is in: `pid` on each of `domicile.browser.windows`, and `PID` in `domicile list-windows`.
- 089b085: Each browser profile has `protections`, all on unless the config turns one off: it blocks third-party cookies, sends Global Privacy Control, and hides the local IP address from WebRTC. Settings › Privacy switches them per profile.
- f2142ac: An extension that calls `chrome.tabs.remove([])` gets its answer. The call never settled.
- 014cd90: When the compositor restarts, an agent's held keys, buttons and clipboard in browser windows end with it.
- 83efebb: Adaptive sync stays on after the computer sleeps while you are on another console.
- d8e9843: The engine is built on Chromium 161.0.8206.0.
- 8fa0909: Agents run JavaScript in the pages they reach: `domicile devtools` sends
  `Runtime.evaluate`, and `domicile mcp` has a `browser_eval` tool. With only
  some windows, an agent reaches only those; with the whole desktop, any page
  and the shell's own.
- 89d3b02: An extension hears a window it opened open and close once, not twice.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 014cd90: A browser window never opens the shell's own page, whatever app it was opened for.
- c9c4826: A page you click into is the extensions' active tab before its own focus handlers run, so a password manager such as Bitwarden offers its logins as soon as you click a login field.
- 33ff97a: Screenshots and screen casts of a browser window on another workspace work. Manganese lays a captured window on a workspace no screen shows out under the wallpaper, as it lays a captured tab out under the tab in front of it, so its page keeps drawing. An agent's `devtools` `Page.captureScreenshot` lists its window as captured until it answers, in place of being refused for a window nobody draws, and the MCP server's `browser_screenshot` takes a window on another workspace.
- f1c2b2d: An installed extension takes each key its manifest suggests that is free at its next start, such as Bitwarden's Ctrl+Shift+L, unless the person cleared it.
- 0a73341: `chrome.windows.remove` closes a private window of an extension allowed there. `chrome.action.openPopup` with no window goes by the private page the user is in.
- 014cd90: An extension you uninstall and install again starts off in your private profile too, even if no private window was open meanwhile. It kept its old switch there.
- d836884: Picking an address from the suggestions of an email field that takes several adds it, instead of replacing the ones there.
- 75e8028: The engine's names for what a `<webview>` reports and takes (security levels,
  crash reasons, page failures, file chooser modes, context menu actions,
  permissions, prompts, pickers, sign-in steps, dialogs and more) are generated
  from the SDK's lists, so the two can no longer disagree.
- 2af23a9: A native window's keys carry the modifiers held and Caps Lock as the page saw them, so one pressed before the window had the keyboard still counts. A key typed after the page moves the keyboard twice goes to the last window it asked for.
- 05b7917: An Electron app's `webContents.setZoomLevel` and `setZoomFactor` zoom its page,
  `WebContentsView.setBackgroundColor` colors its page's background, and a
  frame's `origin` is the one the engine committed, `file://` for a file.
- 2af23a9: An extension's `tabs.captureVisibleTab` fails when the page closes first, instead of never answering. Filling an app's login no longer looks up its made-up address on the network.
- 014cd90: A shell may move an `<app>` out of its page while it answers `domicile-focus-requested`. The press is dropped.
- 014cd90: A double click on an Electron app's message box answers that box alone. A box lists an `id`, which `browser.answerMessageBox` takes as its last argument.
- 2af23a9: A process's `exited` and a watch's `ended` settle after the shell cancels their stream. They stayed pending, and an uncaught error was logged.
- be671b8: The engine reads `domicile`'s commands and writes its replies with code generated from the command socket's schema, which domicile-launch derives from its own types. A refusal for a malformed command names the field that is wrong.
- 707a2ca: `chrome.tabs.onUpdated` reports `favIconUrl` and `audible`.
- 8c88950: An agent's keys in a browser window type what the desk's keymap says, so its text shows up on a nested desk too.
- 014cd90: Browser extensions don't see or reach Electron apps' windows, as on Electron.
- a600e5f: Escape takes the shell's page out of fullscreen.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 014cd90: A cast or recording of a browser window goes on when its page goes to another site, and one of a monitor goes on when the monitor wakes or is plugged back in. Both froze on their last picture.
- ad13420: An extension's options pages, popup windows and side panels close when it is switched off, removed or reloaded.
- 37c5c95: A compositor restarted right after a crash waits for the engine to listen on its broker socket again, instead of sometimes failing to start because it dialed first.
- c3dd4fb: A script connected through `agents.debugging` pastes what it copied in a page.
- 2af23a9: Filling an app's login is safer:
  
  - `<webview>`'s `fillLogin()` types only in the page `loginForm()` found the form in. After the page goes to another site it resolves `false`.
  - The login form `askForLogin()` shows waits for the user's own edits to be submitted: a click on another field, a drop, a cut or an undo no longer sends it half done.
- 5360822: A download that comes unencrypted, such as from a router's page, asks whether to save it and finishes. The `domicile-prompt` is `file-insecure`.
- ebfa98f: A shell command an agent sends names the agent's seat (`onCommand(args, window, agent)`), and `ShellCommandHelp.agent` marks a command an agent runs on its own desk. In manganese, an agent's `workspace <name>` makes that workspace the agent's own: every window it opens opens there, and no screen changes.
- c0977fe: The print dialog names the page being printed. It was titled "Print" for every page.
- 9e97085: Clicking or typing in a browser window an agent used by ref or earlier takes it back, as it does in a native window: the agent's mark goes.
- 34f4903: An extension gets any key its manifest suggests, Chrome's own shortcuts included, such as Bitwarden's Ctrl+Shift+L, except those the shell names with `extensions.reserveKeys()`.
- 2af23a9: Workspace switches take a third of the drawing work on a computer with no GPU.
- 1ff7820: A website takes a file or text dropped on it when the pointer stops before the release, even if it answers only `dragover`.
- 014cd90: A program that connects to the engine's command socket and then sends nothing, or never reads its reply, no longer keeps every later `domicile` command waiting.
- eb0785f: A page an agent acted in by ref, or a script drove, loses the focus they gave it when they leave.
- 9e97085: The desk shows on Intel Haswell graphics, such as a Surface Pro 3, instead of a black screen. Their display planes take no tiled ARGB8888, so the engine now scans such a buffer out as XRGB8888, as it already did for 10-bit formats on Gen 9.5.
- c441cdf: Bytes an Electron app sends over IPC, or a page sends it, arrive as bytes, so VSCodium's window gets past its splash.
- f584359: An Electron app's `render-process-gone` gives Electron's reason (`killed`, `oom`, `clean-exit` and the rest) and the exit code, not always `crashed` and 0, and `app` hears it too. The engine logs each page process that ends.
- 9ad1ed8: `domicile open --profile private <url>` right after the desktop starts opens its window once the profile has loaded, instead of freezing the desktop while it loads.
- 014cd90: A screen capture that leaves a window out shows the other windows with their mesh effects.

## 0.4.0

### Minor Changes

- 7680c50: Extensions work in every browser profile. An extension the user installs from the Web Store or loads unpacked in one profile is installed in every other, starting on (off in a private profile) and switchable in each, and one they uninstall leaves them all. The tray shows the actions of the focused page's profile's extensions and opens their popups in that profile, so an extension switched on only in another profile, such as 1Password in a work profile, has its icon, popup and sign-in there. The SDK adds `extensions.setProfile`, and each action and popup request carries its `profile`.
- 9478a19: Each browser profile in the config is a Chrome profile of its own, with its own sign-ins, site data and extensions; a private profile keeps nothing past its last page. Shells get `domicile.browserProfiles`, each browser window's `profile`, `openBrowserWindow(url, partition, profile)` and `<webview profile>`. Private pages now open in the default private profile. Extensions stay out of it unless its `extensions` names them, rather than through `extensions.settings.<id>.private`.
- 87ac040: The compositor serves `xdg-system-bell-v1`, so a terminal's bell reaches the shell. `domicile.windows.bells()` streams each ring with the `appId` of the window that rang.
- 394ecc7: Electron apps can pop up menus (`Menu.popup`), as Claude's menu button does: the shell draws the app's menu where the button was pressed, with the same look as the app's menu bar, and the entry chosen runs in the app. Shells read a window's popup menu from `popupMenu` (`appPopupMenu` in `@domicile-desktop/sdk/app-menu`) and answer it with `domicile.browser.answerPopupMenu`.
- 2794947: Electron apps can make their windows fullscreen (`setFullScreen`), and they read and hear what the shell makes them (`isMaximized`, `isFullScreen`, `maximize`, `enter-full-screen` and the rest) instead of a window that always reads as normal. Shells read what an app asks from a window's `wantsMaximized`, `wantsMinimized` and `wantsFullscreen`, and report what they made it with `domicile.browser.setWindowState`.
- 0e71fa1: Games and VM viewers can confine the pointer to their window, or the part of it they name, and read raw mouse motion. On a console the engine holds its cursor inside the boxes the shell passes to the new `DomicileHost.confinePointer` (`pointer.confine` in the SDK), across monitors too; `DomicileWindow.pointerRegion` is the client's region. Relative motion now carries the mouse's unaccelerated deltas from libinput as `dx_unaccel`/`dy_unaccel`, so aiming no longer follows pointer acceleration, and a shell's warp still sends no motion. Manganese confines the pointer for the focused window that asks, and follows it as it moves.
- d173ce0: A monitor whose EDID reports 10 bits a channel now scans out in 10 bits where the GPU's planes take a 10-bit format, and its link is asked for 10 bits (`max bpc`), so gradients no longer band. Monitors through a DisplayLink dock stay 8-bit.
- 0bc17bc: Electron apps on the engine get `webContents.debugger` on a DevTools client of their own, and `takeHeapSnapshot`, `savePage` as MHTML, `insertText`, `stop`, `scrollToTop`, `scrollToBottom`, `getPrintersAsync`, `setImageAnimationPolicy`, `setWebRTCUDPPortRange`, `forcefullyCrashRenderer`, `saveVideoFrameAs` and `webFrameMain.collectJavaScriptCallStack`. A window that asks to be drawn offscreen is unsupported, so the app runs on its own Electron.
- 4acd3cd: `domicile open --profile <id> <url>` opens a link in that browser profile, and a link opened without one goes to its site's profile instead of always the default one. The SDK's `browser` gains `profiles`, a `profilesChange` event, `profileFor(url)`, `reopen(id, profile)` and a `profile` option on `open`.
- d0fbc5b: Turn your monitors off on demand with `domicile sleep-displays`, and back on with any key, click or pointer move, or `domicile wake-displays`. Your windows and workspaces stay where they were. Shells get the same through `displays.sleep()` and `displays.wake()`.
- b09fd4b: A window's subsurfaces are drawn inside the window itself, as other compositors draw them. Firefox and Tor Browser windows, which draw everything into a subsurface, now move, scale and fade with their window on workspace switches and other animations, and sit under the shell's overlays. Chromium's extension popups do too. Pointer and touch reach the subsurface under them.
- 23cbfe3: Add `domicile list-inputs [--json]`, which prints each keyboard, pointer and touch device the desktop reads: its kind, how it is attached, its USB or Bluetooth ids and its name. The engine reports the devices through a new `input_devices` callback.
- 6f3ec06: Settings has a Profiles page: a card per browser profile with its color, whether it is private and its extension switches, and one list of the sites that open outside the default profile. Profiles, colors, Private and the default change in the config; extension switches and sites added here are saved by the desktop, under the config's. Adding a site that is already listed points at its row. The engine's command socket answers `browser_profiles` and `pin_browser_site`, and `set_extension_enabled` takes a `profile`.
- 10b47c9: `domicile devtools` sends a DevTools Protocol method to a browser window's page, from a short list that reads and drives the page, and `domicile mcp` offers agents browser tools on it: `browser_snapshot` reads the page's accessibility tree, and `browser_click`, `browser_type`, `browser_key`, `browser_navigate` and `browser_screenshot` act on its elements by ref. `list-windows` gives a browser window's `engine_id`. Private windows are never driven.
- 996cc29: A shell can hear when nobody has been at the desk for a time it chooses (`session.idleAfter`), or a time before the screens blank (`session.idleBeforeBlanking`). These replace `session.idleWarnings` and the `idle.warn_before_seconds` setting, which are gone.
- 5ef4689: Typing in a window ends a group selection (Meta+A) around it. `<app>` and `<webview>` fire `domicile-key-delivered`, which names no key, for each key press their window gets.
- 3e37020: A client asking to be minimized now reaches the shell as `WindowRequest.Minimize`. The shell can also set `WindowState.Resizing` on a window while it resizes it, and the client sees `resizing` in its configure.
- 17236a3: Electron apps hear `session.cookies`' `changed` event, so Slack finishes signing in after "Open Slack" on its website.
- 2a1913f: A display profile can set a monitor's mode and refresh rate. `mode: [W, H]` now lights the monitor at that size, refusing the profile when the monitor does not offer it, and the new `refresh` (in Hz) picks the nearest rate the monitor offers. The SDK's `Display` gains `refreshMhz`, the rate the monitor scans out at.
- cd75f9a: Picture-in-picture video works: a video's picture-in-picture button, or a site's, floats the video over your windows in the corner of its screen. Drag it to move it, drag an edge to resize it, and point at it for play, pause, track, back-to-tab and close controls. Shells list the videos in `domicile.pictureInPicture` and show one with `<app picture-in-picture="id">`.
- 02708ac: Windows can draw in 10-bit (`ARGB2101010`, `ABGR2101010`) and half-float (`ABGR16161616F`) formats, over dmabuf and `wl_shm`, and keep their extra precision on the page. Over `wl_shm` they can also draw in `XRGB2101010`, `XBGR2101010` and `XBGR16161616F`. Output stays 8-bit for now.
- c454256: A display profile can drive a monitor in HDR (HDR10) with `hdr: true`, and set how bright ordinary content's white is there with `sdr_white` (203 cd/m² by default). It is off by default and used only where the monitor's EDID takes PQ and its connector scans out in 10 bits. The SDK's config types gain both fields, and Settings reads profiles that set them instead of refusing them.
- 09a3ad4: The profile menu switches the page's profile's extensions on and off. Every profile now has every extension the config names, switched on or off in it, so one switched off keeps its data. A profile whose config names its `extensions` has those switches locked to the config; any other starts each extension on (off in a private profile) and leaves it to the user. Shells get `browser.setExtensionEnabled(profile, id, enabled)` and each profile's `extensions`, `enabledExtensions` and `lockedExtensions`.
- 24b88fb: Dragging the title bar or edge an app draws itself, such as a GNOME app's header bar or Firefox's tab strip, moves or resizes its window. The compositor checks the press is still held, takes it from the app, and reports `WindowRequest.Move` or `WindowRequest.Resize` (with a `ResizeEdge`); Manganese runs the drag as it does a Meta drag.
- 81215c5: A shell can name any window to a capture tool. Each window's `toplevelId` and each browser window's `toplevelId` is its identifier on `ext-foreign-toplevel-list-v1`, so a shell can hand it to a tool such as `grim -T` instead of matching by title. The compositor sends a native window's on `app_appeared` and the browser windows' on `browser_toplevel_ids`.
- 53319a2: The engine registers Electron apps' own schemes as it starts, from `--domicile-electron-schemes=app:standard,secure;…`, with Electron's names for the privileges (`standard`, `secure`, `bypassCSP`, `corsEnabled` and `supportFetchAPI`). Every child process gets the switch, so a URL parses the same in each. The Electron socket's `ready` names the schemes registered and their privileges. See docs/architecture/ELECTRON-APPS.md.
- d566f68: A cursor an app draws itself, such as a game's, an image editor's brush or a VM viewer's, now shows in place of the arrow. The compositor sends each image the app commits as a PNG on `app_cursor`, and `DomicileWindow.cursorImage` gives it to the shell as a CSS `cursor` value. Manganese sets it on the window's element.
- 86c57d9: An agent let reach the entire desktop can be remembered, and comes in without asking from then on. A running agent's reach can be changed from the bar, and Settings › Agents lists every agent connected or remembered, to stop or forget. `domicile list-agents`, `stop-agent` and `forget-agent` do the same. The SDK adds `PortalAnswer.Agent(reach, remember)`, `PortalAnswer.Change()`, the dialog's `current` and `remembered`, `portals.changeAgent`, `portals.agents` and `portals.forgetAgent`; `AgentDialog` draws the Remember switch and the change dialog, and the capturing indicator and Manganese's bar a Change button.
- 51a769e: `browser.clickMatch(id, selector)` and `<webview>.clickMatch(selector)` click the first shown element in a page matching a CSS selector, as a press of the mouse's main button does, and resolve whether one matched.
- 52e71af: Private windows are a private browser profile's: its extension switches say what runs there. The config's `extensions.settings.<id>.private` is gone, and a config that sets it is refused; so are the SDK's `inPrivate` on installed extensions and in `configureExtension()`, and the Settings app's and tray's "Allow in private windows". The tray now shows the extensions of the last focused page's browser profile ("Extensions in Work"): its icons are those switched on there, and its switches switch them in that profile, locked where the config sets them.
- dd0fb71: Games and VM viewers can read how far the mouse moved (`zwp_relative_pointer_v1`), to turn a camera or drive a guest's mouse. A shell's pointer warp sends no relative motion. Locking and confining the pointer come next.
- a77b1e0: Electron apps whose windows ask for Node.js in their pages (`nodeIntegration`, or `sandbox: false`) now run on Domicile's engine instead of falling back to their own Electron. Such a page gets its own unsandboxed renderer with Electron's Node in it, as Electron gives it; every other page stays sandboxed.
- 8c477cc: Name a monitor to turn only that one off, like `domicile sleep-displays DP-1`. It keeps its windows and workspace, and stays off while you use the others until `domicile wake-displays DP-1`. Shells pass the name to `displays.sleep()` and `displays.wake()`.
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
- ebfad4b: A site's "Sign in with" account chooser (Sign in with Google and other account providers) now works, drawn by the shell: over the page after you press the site's button, or in the page's corner when the site offers it on load. Shells get it as the `domicile-identity` event on a browser window's element.
- bf01c26: An Electron app's preload has `ipcRenderer.sendSync` and `ipcRenderer.postMessage` with message ports. `sendSync` reaches the app as `ipc_send_sync`, and the page waits until the app's `ipc_reply`. Ports travel both ways: `ipc_post` carries a message and the ports that went with it, `port_post` and `port_message` carry what goes over a port, and `port_close` and `port_closed` say when one end closed. `page_gone` says a new document replaced a window's page, taking its ports. See docs/architecture/ELECTRON-APPS.md.
- b10e007: The night light now works on a monitor driven in HDR. A gamma ramp there would bend the PQ curve the panel decodes, so the monitor keeps an identity ramp and the night light becomes a color matrix viz applies in linear light (`domicile_displays_set_color_matrix`). `wlr-gamma-control` clients get `failed` on such a monitor, since their ramps assume SDR.
- ec46c2d: An Electron app's sessions take `session_call`s: `cookies.get`, `set`, `remove` and `flushStore`, `clearStorageData`, `clearCache` and `setUserAgent`, each answered by a `session_result`. They act on the session's own partition, and a session's user agent reaches its windows' pages. See docs/architecture/ELECTRON-APPS.md.
- 69247ca: The tray has a menu of every icon at its end. Pin or unpin any app or extension icon, switch extensions on and off, and change what each can do: its options, which websites it can read, private windows, local files and user scripts, or uninstall it. Settings your config sets show locked. Shells get the same through `domicile.extensions.installed`, `setEnabled`, `configure` and `uninstall`. `Menu` holds check, radio and submenu items, and `ListRow` takes `actions` beside a pressed row.
- bc8db8f: Remove a copy from the clipboard history: `clipboard.remove(id)` in the SDK, and a Remove button and the Delete key in manganese's clipboard panel. Each entry says whether it is `current`; removing the current one empties the clipboard.
- e821d1f: A display profile can turn on adaptive sync (variable refresh rate, FreeSync, G-Sync Compatible) per monitor with `adaptive_sync: true`. It is off by default, asked for only where the monitor and driver report support, and retried without it when the driver refuses the modeset. The SDK's `Display` gains `adaptiveSync` (`unsupported`, `off` or `on`), which says what the hardware is doing. Settings now reads profiles that set `refresh` or `adaptive_sync` instead of refusing them.
- 4c6346e: An Electron app's windows load through its sessions and protocol handlers. `open_window` names a window's session, a partition inside the app's own. `handle_protocol` and `unhandle_protocol` send a session's requests for a scheme to the app as `protocol_request`, which the app answers with `protocol_response` (a whole body, a file, or a stream of `protocol_data` ending in `protocol_end`). A window opens a `file:` URL, or one in the app's own scheme, once its session handles that scheme, which is how `loadFile` works; `http` and `https` go to the network unless the session handles them. See docs/architecture/ELECTRON-APPS.md.
- eeb828a: Electron apps can share the screen. `desktopCapturer.getSources` gives one source the desktop's share picker stands for, as Electron does under Wayland, and a page's `getUserMedia()` with `chromeMediaSource: "desktop"` opens that picker, with the source's sound when asked. `session.setDisplayMediaRequestHandler` is accepted, and `getDisplayMedia()` opens the same picker, as Electron's `useSystemPicker` does.
- 8ff882e: Extensions can run in private windows. Each extension's chrome://extensions settings are now yours to set: whether it runs in private windows and on local files, whether it may run user scripts, and which sites it runs on (when you click it, on specific sites, or on all sites). Set them in the config's `extensions.settings`, by extension id, or in the Settings app, which shows the ones an extension can use while it is on and moves Options and Uninstall to the bottom of its row. A setting the config drops goes back to Chrome's default.
- c5712b3: Electron apps on the engine get `webContents.executeJavaScript` and `webContents.mainFrame`, a `WebFrameMain` for the page's one frame. Claude Desktop calls both as it starts, and ran on its own Electron for want of them.
- 7e433e1: The engine takes Electron apps on a new socket, `--domicile-electron-socket`, which the desktop passes and names to apps in `DOMICILE_ELECTRON_SOCK`. An app's `electron-host` says hello and opens app windows in the app's own partition, and hears each window load, change its title and close. See docs/architecture/ELECTRON-APPS.md.
- b9c14d1: Pages and the shell now compose text from an input method such as fcitx5 or
  IBus, as native windows do. Its candidate list does not show over them yet.
- 6e41263: An Electron app's window can ask for the user's attention, let the pointer through and take a shape (`flash_frame`, `set_ignore_mouse_events`, `set_shape`), listed to the shell with the window; the mouse's back and forward buttons reach the app (`app_command`); a page captures one of its app's windows by its `getMediaSourceId`; and an app opens `about:blank` and `data:` pages.
- 0a4d218: The SDK's `Display` gains `hdr` (`unsupported`, `off` or `on`), `peakLuminance` (the panel's peak in cd/m², zero when its EDID reports none) and `sdrWhite` (the white SDR content is shown at while HDR is on), so a shell can offer HDR only on the monitors that take it.
- 0099cfa: Shells and app modules are now cross-origin isolated, with no COOP or COEP headers: `crossOriginIsolated` is true and `SharedArrayBuffer` works, so threaded wasm and tools like the TypeScript language service run. Nothing they load is checked for CORP. Pages in a `<webview>` are unchanged.
- 9c805c4: Back and Forward list the pages that way on a long press or right click, as in Chrome. `<webview>` gains `history()`, `goToHistoryEntry()` and `goToHistoryEntryInNewWindow()` for shells' own menus.
- ff5a1d0: `domicile list-windows` marks private browser windows, and its `--json`
  gives each browser window's address (`url`) and whether it is private.
- 5857069: An Electron app's `setPermissionRequestHandler` answers its pages' permission requests in place of the shell: the engine sends `permission_request` while a session has a `permission_handler`, and the page gets the app's `permission_answer`. See docs/architecture/ELECTRON-APPS.md.
- 09be8b7: Text fields in pages, web apps and Electron apps check spelling, in American English unless the config's `spellcheck.languages` says otherwise. The dictionaries ship with the engine and are never downloaded. A context menu event over a misspelled word carries `misspelledWord`, `spellingSuggestions` and `replaceMisspelling()`, and runs `add-to-dictionary`; manganese puts the suggestions at the top of the field's menu.
- da632d6: A shell can give you a way back from a VM or remote desktop viewer that holds your shortcuts. A chord bound `--inhibited Meta+Escape` stays the shell's while that window has the keyboard, and `keyboard.switchShortcutsInhibitor` turns the window's hold off and on. Manganese has a `shortcuts-inhibitor toggle` command to bind to it.
- 9b20adc: Capture tools that pick a window from the toplevel list, such as `grim` and
  `wf-recorder` through `ext-image-capture-source-v1`, now see browser windows
  too, and capture a browser window's page alone.
- 85ad296: Electron apps' menu bars reach the shell. The Electron socket sets a window's menu with `set_menu_bar`, and a browser window list includes it as `menu` (the entries as JSON), with `menuBarVisible` and `menuBarAutoHide`. A shell clicks an entry with `clickBrowserWindowMenu`, and the app hears `menu_clicked` with the entry's id. A `<webview>` also fires `domicile-guest-keyup` for a modifier let go of in its page, so a shell can tell an Alt tap from Alt held for a chord.
- e4f3394: Right-click a video for "Picture in picture", and drag a picture-in-picture video's progress bar to move through it. Shells get the menu's `picture-in-picture` action with `canPictureInPicture` / `inPictureInPicture`, and `pictureInPicture.seek(id, seconds)`.
- e7b707c: The profile menu pins a site to a browser profile, so it opens there from now on. The engine keeps the pins across restarts, under the config's own `browser.sites`: a site the config names shows locked. Shells get `browser.pin(site, profile)`, `browser.siteFor(url)` and each profile's `pinnedSites` and `configSites`.
- 8a2777f: Electron apps' views (`WebContentsView`) reach the shell. The Electron socket opens a view with `open_window` and `"view": true`, and places a window's views with `set_views`. Each page's size goes back to the app as `resized`. A browser window list includes each view right after the window that holds it, with `parent`, `x`, `y`, `width`, `height` and `isHidden`, so the shell can draw it where its app asks or lay it out its own way.
- 291a7ee: An Electron app's window runs its preload. `open_window` on the Electron socket takes the preload's source, which the engine runs in its own isolated world before the page's scripts, with `require("electron")` giving it `contextBridge.exposeInMainWorld` and `ipcRenderer`. `ipcRenderer.send` and `invoke` reach the app as `ipc_message` and `ipc_invoke`, the app answers with `ipc_reply`, and `ipc_send` reaches the page's listeners. `sendSync` and message ports are not there yet. See docs/architecture/ELECTRON-APPS.md.
- b95da52: An agent asks before it drives the desktop. `domicile mcp`'s first tool call runs `domicile agent`, which puts an `agent` dialog to the shell: the entire desktop, or only the windows the user checks. Every tool call after is checked against the answer, and the agent is listed as an `agent` capturing session, with what it did last, until it disconnects or the user stops it. The SDK parses them as `PortalKind.Agent`, `PortalAnswer.Agent` and `CapturingKind.Agent`; `<PortalDialogs />` draws the dialog and takes `omitAgents`; Manganese's bar shows each agent as a violet pill with a Stop button.
- 3d4b329: An Electron app's `setWindowOpenHandler` decides on its pages' new windows (`window.open`, `target="_blank"`, a middle click) before any opens. A denied window opens nothing, so a link the app hands to `shell.openExternal` opens in the user's browser with their sign-ins, not in the app's storage; an allowed one is a new `BrowserWindow` of the app, and `did-create-window` fires. `electron.profiles`, `domicile open --electron --profile` and the guess that sent noopener links to the browser are gone.
- 53ff70a: `domicile dev <entry>` serves a shell from its source with hot module replacement: an edit applies as you save, and with React Fast Refresh the shell keeps its state. Ctrl-C goes back to the shell it replaced. The engine reaches the builder's Vite dev server over a private socket, so no port opens.
- 9478a19: Pages open in the profile of their site: the most specific of the config's `browser.sites`, or the default profile. A link, the address bar or back and forward to a site of another profile moves the window's page there in place, keeping its window and its history. Shells get `reopenBrowserWindow(id, profile)` to move a page by hand and `browserProfileFor(url)` to ask where a site goes.
- a85afe8: Electron apps' message boxes reach the shell. The Electron socket asks a box over a window with `show_message_box`, and a browser window list includes the box it shows as `messageBox` (JSON), one at a time. A shell answers with `answerBrowserWindowMessageBox` (`browser.answerMessageBox` in the SDK), and the app hears `message_box_answered` with the button and the checkbox. A window that closes answers its boxes with their cancel buttons.
- d921f45: The engine now builds Electron's Node against its own V8 and BoringSSL, as Electron does, with Electron's patches to Node, V8 and BoringSSL. It is the first step toward Electron apps whose pages use Node running on the engine.
- 25522ef: Set how held keys repeat with `input.keyboard.repeat` (`delay_ms`, `rate`; 0 turns repeat off). Native windows and pages follow it, and a reload applies it without resending the keymap. The default is 500 ms and 25 a second.
- 19cc2c5: Tapping Super on its own opens and closes the overview, as it does on GNOME and KDE. Holding Super for a shortcut, a drag or a scroll still works as before. Shells can bind a tap of any modifier alone by writing just its name, such as `Meta` or `Alt`, in their keybindings.
- a5ade39: Games and VM viewers can lock the pointer (`zwp_pointer_constraints_v1`). The compositor offers the lock to the shell for the window under the pointer as `pointerConstraint`, and tells the client only once the shell holds a pointer lock on the window's `<app>` and reports it with `windows.pointerConstrained()`. The engine grants a shell's pointer lock with no click first and no browser bubble. Manganese locks for the focused window and lets go when the keyboard moves away. Confining the pointer to a window is offered but not taken yet.
- 5315b06: A video entering picture-in-picture grows out of its place in the page, and "Back to tab" shrinks it back in. Shells read where it was from the video's `source`.
- 0d72a18: Electron apps on the engine control their pages: `insertCSS`, `executeJavaScriptInIsolatedWorld`, `reloadIgnoringCache`, `capturePage`, `printToPDF`, device emulation, frame subscription, `copyImageAt`, `copyVideoFrameAt`, `adjustSelection`, caret browsing and the WebRTC IP handling policy. Windows have parents, modals and `setEnabled`, and `getProcessId`, `isWaitingForResponse` and the frame lookups (`webContents.fromFrame`, `webFrameMain.fromId`, `fromFrameToken`, `focusedFrame`) answer from the page.
- 6aad1fa: CSS `zoom` on an `<app>` zooms a native window's content and keeps it sharp: the client draws at its display's scale times the zoom, at a logical size that much smaller, so its buffer still fills the box. Popups share their window's zoom.
- d405cb2: Electron apps now draw their own right-click menus, as on Electron: a page's context menu reaches its app as webContents `context-menu`, so Claude Desktop's, Slack's and Element's menus show.

### Patch Changes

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
- 46aca63: A window on another workspace or behind a tab no longer keeps the display compositor waking at the screen's refresh rate, which kept the panel from saving power while idle.
- 1eb4799: An Electron app's sandboxed preload gets `process.versions.electron` and `process.resourcesPath`, which the host now sends in `hello` for every page, not only Node's. `webFrame.insertText` types at the page's focus, `webFrame.setVisualZoomLevelLimits` sets pinch zoom's limits, and the rest of Electron's renderer `process` (`contextId`, and calls such as `getCPUUsage` that say they don't work yet) is there, so a preload no longer finds `undefined` where Electron has an API.
- d59061f: The engine is built on Chromium 160, with its fixes and web platform updates.
- e713589: An Electron app hears its pages' `login`, `certificate-error` and `select-client-certificate` and answers them, and a `ClientRequest` hears `login`; a sign-in no listener takes still asks through the shell. Sessions gain `clearData`, `clearAuthCache`, `clearCodeCaches`, `resolveHost`, a working `preconnect`, `getStoragePath` and `storagePath`, the shared dictionary calls, `registerPreloadScript` and its kin, and a `serviceWorkers` that knows the running workers and fires their events.
- 0246a64: On a console, the pointer shows the desk's cursor theme right after undocking, instead of Chromium's own cursor until it passes over a native window.
- 193c954: On a console, the pointer keeps the desk's cursor theme when a monitor at another scale appears, such as after undocking. Until the theme loads at the new size, the nearest size already loaded stands in, instead of Chromium's own cursors. A pointer theme that falls back to Chromium's cursors now says why in the journal.
- 75410e6: A window is black, not white, until its page's first frame, so the desktop no longer flashes white between the boot screen and the shell.
- 03dcccf: Holding Super for a moment and letting it go no longer opens the overview: only a quick tap, up to 300 ms, does. Shells can set another limit with `keyboard.grab("Meta", { longestTap })`.
- d15f3e6: A page that stays fullscreen after leaving it, so its window looks stuck, is now a bug Domicile reports: a notification with a "Report it" button, and an error in the log.
- 44f2b63: A screenshot or screen cast of an Electron app's window shows its views, such as Claude's chat, where the app placed them, instead of only the page under them.
- aa797e7: A page, browser window or move to a browser profile that is still loading now waits for it to load, instead of blocking the desk while it reads the profile from disk.
- 1f24dcd: The engine's logs for a page stuck at an old size say more about where its frames stopped: where its tiles' raster tasks are (queued, running, finished but never collected, or waiting on an image decode), what its scheduler is waiting on, and, when it gets no begin frames, why the GPU process sends it none.
- 771ba77: The night light warms the pointer on a monitor with no gamma table, such as one on a DisplayLink dock, instead of leaving it white and looking blue on the warm screen.
- 607db5b: An Electron app's downloads go where its session's `will-download` says, and its `DownloadItem` hears how they go, so Slack's downloads save instead of sitting as hidden temporary files.
- 274e12d: Night light and other color ramps set right after startup or a monitor change now stick, instead of being dropped until the next modeset.
- 3c6a947: At `domicile set-log-level debug`, the engine logs each window's embed and frame sink, monitors as it reads them, Electron apps' requests by type, and extension windows; at `trace`, each buffer imported and submitted.
- a575c6d: Sleeping or waking the monitor that hosts the desktop (usually the laptop panel) no longer moves the pointer to another monitor, so focus stays on the window you were using.
- f268f2d: A shell can open a scheme's links itself: `domicile.shell.links(["mailto"])` claims them, and `domicile open` (so `xdg-open` and apps' links) and the Email portal hand them to the shell instead of an app.
- 9d0d2a1: On the power-saver profile, only browser windows you aren't using drop to 30 fps. The shell, native windows, Electron apps and the focused page keep their full frame rate.
- ada112b: A PDF no longer goes blank after you switch away from its tab and back.
- 183d286: A window's buffer the GPU read on several streams no longer crashes the compositor. A crashed compositor now restarts: the processes it started no longer hold its connection to the browser open.
- f658eb3: Each frame tells a DisplayLink dock only the part of the screen that changed, so its driver should use less CPU.
- 7f72671: The pointer being Chromium's while its theme loads, as on every start, is a debug line instead of three errors. A missing theme, or one lacking a cursor, is still an error.
- 70c8440: A window holding a shortcuts inhibitor, such as a VM or a remote desktop viewer, now gets the three- and four-finger swipes and holds the shell binds, as it already gets the shell's key chords.
- 85bdbf2: Sleeping, waking or unplugging the monitor the shell runs on no longer restarts the shell.
- 5a70826: A video entering picture-in-picture grows out of its page again, the close button shrinks it back too, and neither way flashes. `<app picture-in-picture>` fires `PICTURE_IN_PICTURE_SHOWN_EVENT` once it draws the video.
- 5c11ddc: `domicile list-bindings` prints the running shell's keys and gestures in each
  binding mode and what they run. A shell command can now answer, and
  `domicile send-shell` prints the answer: Manganese's `get-workspaces` and
  `get-tree` answer with JSON, as `swaymsg -t get_workspaces` and `get_tree` do.
  
  Breaking: `onCommand` may return `Ok({ output })`;
  `shell.commands(help, bindings)` takes the bindings, which `bindKeys`
  describes for you; and `shell.answer(sent, ran)` takes the command's `Result`.
- a575c6d: Sleeping or waking one monitor no longer flashes the others.
- f0352b4: A window's buffer its app destroys is dropped only once the GPU has finished reading it. A window that resized and then sat still, such as GIMP or LibreOffice beside a browser window, no longer stays blank white.
- 7d558a7: PDFs no longer lose thin strokes in their text on a monitor at a lower scale than the desktop's highest, as on a docked laptop.
- 5bd60a5: The engine keeps one spare renderer process at rest instead of two, so an idle desktop uses about 35 MiB less memory.
- 01f4ed1: Pages drag text, images and links on the desk. The DRM and headless desks had no drag handler, so every drag ended before it started.
- 2f0afb2: Electron apps' pages get Electron's user agent (`Name/1.2.3 Chrome/… Electron/…`), and `app.userAgentFallback` and `session.getUserAgent()` give it, so apps such as Claude tell they run in Electron. A page's `dom-ready` comes at its DOMContentLoaded.
- 00aa5ba: `domicile set-log-level <level> [<subsystem>...]` turns the logs up or down while the desktop runs, in the compositor and every engine process, until it restarts. `--reset` goes back to the starting levels.
- 83253e1: The engine is built on Chromium 160.0.8179.0.
- 13851e8: Animations no longer stutter on a monitor running adaptive sync. The engine used to treat each page flip on such a monitor as a vsync and push the next frame back by the time the last one took to draw.
- c7c7f0b: The engine logs an error saying what a page's compositor thread did when it goes 2 seconds without sending a frame at its new size.
- 4fc31d6: Electron apps can edit and search their pages. `webContents.undo`, `redo`, `cut`, `copy`, `paste`, `pasteAndMatchStyle`, `delete`, `selectAll`, `unselect`, `centerSelection`, `replace` and `replaceMisspelling` now work, and so do the Edit menu's roles, which used to fail when clicked. `webContents.findInPage` searches the page and answers with `found-in-page`, as in Electron, and `stopFindInPage` ends the search.
- bbb7bfe: A window no longer freezes at its old size after it moves or resizes on a desk with monitors of different densities.
- c13eedc: Agents read and drive the shell's own bars, panels and dialogs as text: `domicile devtools shell`, and the MCP browser tools' window `shell`.
- dbb98b6: On a console, the pointer is drawn for the display the desk's host is on once the displays settle after a change, such as an undock. A hotplug could leave it drawn for a display that was gone, at scale 1. The journal now says which display the pointer is drawn for, when the theme loads, when a cursor is Chromium's own, and when a cursor change reaches no window.
- 9a3e343: An extension's own page, such as 1Password's setup page, opens in the browser profile that asked for it instead of the default profile, where the extension may be switched off and its page loads blank.
- fa18894: The engine's log for a page that draws nothing at its new size names the page (renderer pid and URL), counts the frames the display dropped without drawing, and says when the page last showed a frame.
- 49e9059: On a virtual GPU (vmwgfx, virtio-gpu, qxl), the pointer's tip is drawn where clicks land: the DRM cursor carries its hotspot.
- 0bf960f: A night light or gamma change now shows on a monitor at once, even when nothing on it is redrawing.
- e6e4c44: A window shown again after another workspace or tab draws from the tiles its page kept, instead of rastering the whole page in the middle of the slide.
- 7d6b0e0: Slack on the engine signs in again: a sandboxed Electron preload's `process` is an EventEmitter that says `loaded`, `document-start` and `document-end`, as Electron's does. Slack's preload threw without it and never exposed its `desktop` bridge.
- bf53631: The engine logs an error when a page goes 2 seconds without drawing at its new size after a resize, which leaves it frozen at the old size.
- 25a7b55: Zooming a PDF zooms the document once: desk tabs take Chrome's manual, per-tab and disabled zoom modes from `chrome.tabs.setZoomSettings`.
- a575c6d: Sleeping or waking the monitor that hosts the desktop (usually the laptop panel) no longer shifts the picture on the other monitors for a moment.
- d6373e3: A shell's console messages keep their severity in the desktop's logs, so its errors show by default and `console.debug` shows at `domicile set-log-level debug shell`. `logger(subsystem)` from `@domicile-desktop/sdk/logger` names the part of the shell that said each line, filed as `DOMICILE_SUBSYSTEM` in the journal.
- 6642166: A desktop running a checked engine, as `main` does between an engine change and the next nightly build, says so in a notification and points you to stable or a release.
- dbc8eb2: The pointer follows a display's new scale or turn. After undocking, the laptop panel is scaled only after it is added, and the pointer stayed at 1x until a window opened.
- fdee121: Fix the lock screen not getting typed keys when a window had the keyboard as the desk locked. Locking now gives the keyboard to the page, and the engine keeps every key on the page while locked, logging an error if a window still has the keyboard.
- ee4a5bd: The engine's log for a page that sends no frame at its new size also says, in full, what the page's tiles are waiting on.
- a1d96a3: A page whose renderer answers the browser with a reply to the wrong request crashes and offers a reload, instead of hanging. The engine logs each message mojo refuses, and why.
- 5c66a46: An Electron app's pages in its own scheme reach the LAN and VPNs with no Local Network Access prompt, so Element reaches a homeserver behind WireGuard.
- 51b4aef: The engine's log for a page that never acks a resize also names the page: its renderer's process, what kind of widget it is, and its URL.
- 2ce6387: The engine logs an error when a page stops being asked to draw, which leaves it frozen, and when a page drops a run of draw requests as out of date.
- 3927dd2: The engine shuts down cleanly when the desktop ends. A second SIGTERM, which a session end always sends, no longer kills it part way through saving its profile (patch 0259), and the launcher signals the browser alone and waits up to 15 s for it instead of 3 s. Before, every start counted the last session as a crash.
- 789a740: Extensions the config installs from the Web Store stay on across restarts. The engine grants their permissions, which Chrome otherwise found missing at each start and switched them off for. Switching an extension on grants its permissions too, and an extension the config names but never recorded, such as after a crash, uninstalls when the config drops it.
- 2d0971d: The desktop's logs are quiet by default again. Turning up one subsystem shows only that subsystem's engine lines, not every engine file's. Pages' and extensions' consoles appear only when everything is turned up. Apps the desktop starts log under their own names at `info` instead of as the compositor's errors, and the web-agent relay under `domicile-relay`. The engine no longer turns on a V8 flag its V8 rejects, which wrote "unrecognized flag" hundreds of times a boot. A broken unpacked extension is reported once, not once per profile and reload. Chromium's fallback art for the hidden pointer is no longer reported as an error.
- 756c1bd: `domicile list-shell-commands` (also `send-shell --help`) prints the commands
  `send-shell` takes, as the running shell describes them. `send-shell` now fails
  with the shell's reason when the shell refuses a command or never says it ran
  it, instead of always succeeding.
  
  Breaking: `bindKeys` takes `commands`, describing what `onCommand` runs, and
  `onCommand` returns `Ok("ran")` or `Err(reason)`. `shell.commands(help)`
  replaces listening without a description, and `shell.answer(sent, refused)`
  reports how each command ended. Manganese describes all of its commands.
- 7f72671: A page that has never drawn, such as a new page before its first navigation or an empty cross-site frame, no longer logs as a stalled page at ERROR. A page that drew and then stops still does.
- 99742b4: The engine lists cameras and microphones on the first ask instead of at startup, and answers that ask once they are listed. Chrome's dictation, which listed microphones as each tab opened, stays off. An idle desktop no longer runs Chromium's audio service (~35 MiB).
- f7fae92: The engine logs an error saying what holds a page that goes 2 seconds without drawing at its new size.
- fa96f94: An Electron app hears its pages' state from the engine: their history, whether they're loading, which has the keyboard focus, their renderer's pid and whether it crashed. `webContents.navigationHistory` (and `canGoBack`, `goBack` and the rest) now walk the page's real history, `BrowserWindow.getFocusedWindow` and `isFocused` follow the page's focus, and `isLoading`, `isCrashed` and `getOSProcessId` answer truly, with Electron's `did-start-loading`, `did-stop-loading`, `focus`, `blur` and `render-process-gone` events.
- 9305fc5: A window's new buffer reaches the desktop only once the GPU has made its image. A window that resized and then sat still, such as Blender, no longer stays blank.
- bce2815: Pinching a PDF no longer magnifies its rendered image, which pixelated its text. Only the PDF viewer zooms it.
- 217a403: A `<webview>`'s download asks its element where to go before Chrome's one-picker-at-a-time queue, so a picker that is never answered no longer stops every later download in the profile from asking.
- bc3a82e: A `<webview>` hidden with `display: none` keeps its page's compositor viewport, so the tiles it kept are still there when it is shown again. Switching to a workspace with a browser window no longer rasters its whole page in the middle of the slide.
- 78e8b7f: A screenshot or screen cast the engine can't capture now fails at once with the cause, instead of timing out. Nested in a Wayland session whose GPU can't make dmabufs, captures now come in shared memory, so `domicile screenshot` works there.
- e04bf9d: - The engine's GPU process loads Mesa's GBM backends and DRI drivers before its sandbox, so a card handed over later finds the libraries they link. On NixOS, LLVM was refused ("libLLVM.so.21.1: Permission denied") and the card showed only software output.
  - A driver that does not load logs the loader's reason as an error.
- 52a2a9c: Opening, closing and settling a browser window no longer rasters its page again every frame, which made these animations janky on heavy pages. A fading window also reuses its page's last drawing instead of redrawing it each frame.
- 7e80ff9: A call to a page's widget sent just before the widget closes reaches it before the close, instead of being dropped with "came after the interface disconnected" in the log.

## 0.3.0

### Minor Changes

- c664ef4: Shells bind touchscreen swipes in from a screen's edge, written `edge:left`, `edge:right`, `edge:top`, `edge:bottom` or `edge`, beside their keys and touchpad gestures. A finger landing at an edge the shell binds waits until it is clearly coming in; a scroll or tap there still reaches the app underneath. Manganese swipes between a monitor's workspaces from its side edges.
- 1af639c: File access, client certificate, Bluetooth pairing and extension permission prompts now ask in the shell, over the page, instead of in Chrome's unstyled dialogs drawn over the desktop. Sites in browser windows can now be allowed to edit files they open. `<webview>` fires `domicile-prompt`.
- eba7d0d: Night-light apps such as gammastep and wl-gammarelay-rs work: Domicile speaks `wlr-gamma-control`, so each can warm, dim or curve each monitor on its own. While an app holds a monitor, the shell's night light leaves it alone, and takes it back when the app lets go. `displays.setColorTemperature(kelvin, display)` warms one monitor by name.
- af7415e: Hide the pointer while typing and after a pause in pointer input, with `theme.cursor_hide_when_typing` and `theme.cursor_hide_after_ms`. The next pointer move, click, scroll or touchpad gesture shows it again.
- bb1e4cb: A page's tooltips, the "send the form again?" question on reload and the "page isn't responding" question are now the shell's, instead of Chrome's. `<webview>` reports its tooltip as `tooltip` with `domicile-tooltip-change`, and `domicile-prompt` gains the `resend-form` and `unresponsive` kinds. Reloading a page a form posted to used to do nothing; it now asks.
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
- 56275da: A touchpad pinch works with several monitors. With the pointer on any monitor but the one hosting the desk, a pinch did nothing, with or without Meta.
- 16f8ff4: App windows no longer flash white while they resize. An app may throw away a frame the screen is still showing, such as one drawn at its old size. The engine now keeps that frame until the screen is done with it, instead of drawing a blank in its place.
- a542f66: On a console, the pointer keeps the desk's cursor theme when it comes back from hiding over a window that names no cursor, instead of switching to Chromium's own arrow.
- 9554847: A pointer hidden by typing stays hidden when the shell moves it to follow keyboard focus, such as on switching windows, opening one or closing the focused one. Only a hand on the mouse or touchpad shows it again.
- a006e48: The GPU process no longer runs without its seccomp filter, at random, when a thread it joined just before its sandbox started is still listed in `/proc`.
- d69b2f4: A page's notification names its browser window, so only the Gmail inbox's own window has its duplicate notifications cleared; Gmail in another window notifies again.
- f14ec1c: A tty desktop whose graphics card cannot draw, even on the CPU, no longer restarts its GPU process forever on a black screen. Chromium's GPU crash limit is back on, and when no GPU mode works `domicile` stops with "renderer unavailable" and exit code 69.
- 4b5b6f7: On a tty, a website's own pointer image (such as the hand over a Google map) turns with a rotated monitor instead of showing on its side.
- e8696d9: `domicile load-shell` goes back to the shell you had when the new one fails to run, and prints why.
- cdb3534: Stop touchpad flicks in native apps from scrolling far past where you aimed. Native apps get libinput's scroll distance and run their own momentum; scroll acceleration now applies to pages only.

## 0.2.1

### Patch Changes

- 0eedcd6: On a tty, Mesa can open the card inside the GPU sandbox, and VMware cards are off Chromium's GPU blocklist, so a VMware guest with 3D on composites on the GPU instead of the CPU.

## 0.2.0

### Minor Changes

- fdad979: Middle-clicking Back or Forward in a browser window's address bar opens that step in a new window, as Chrome does in a new tab. The new window keeps the page's history, and the window you clicked in stays where it was.
  
  `<webview>` gains `goBackInNewWindow()` and `goForwardInNewWindow()`.

### Patch Changes

- 8d8417d: App windows show when the engine's GPU process falls back to software, as in some VMs: the compositor sends them in memory instead of leaving them transparent.

## 0.1.0

### Minor Changes

- fe90bca: App windows can belong to an app id, and a launch can reuse that app's open window instead of opening another: `domicile open --app --id <id> --reuse focus|navigate <url>`, or `browser.openApp(url, { id, reuse })`. Windows list their `appId`. `browser.countMatches(id, selector)` counts elements in a browser window's page, hidden or not.
- 66d220b: Show a browser window's zoom and finished downloads in popups that hang from the address bar, as Chrome does. The downloads popup lists each file with Open, Show in folder and Remove from list, and the Downloaded indicator opens it again. `<webview>` gains `downloadCompletedPaths` and `removeCompletedDownload()`; `Popover` gains `anchor` and `quiet`; `ListRow` gains `endOnHover`.
- d3a65c5: Clipboard history rows say whether a copy is an image: `DomicileClipboardEntry.image` is true for an image with no text, and manganese's clipboard history draws those rows with an image glyph.
- eca2588: Clipboard history rows show a thumbnail of a copied image: `DomicileClipboardEntry.thumbnail` is a small PNG `data:` URL (empty for none; the SDK gives `undefined`), and `RowTile` takes a `picture` to draw in place of its glyph.
- 9fe15f8: Downloads from every window, browser and app alike, now show in one Downloads item on the bar, shown while there are any. It says how far the downloads in progress have come, and its panel lists each download with where it came from, to cancel, open, show in its folder, or remove. The address bar's downloads chip and the downloads popup over the page are gone.
  
  The engine keeps one list of the desk's downloads, so a download outlives its window. The SDK reads it as `domicile.downloads` (`list`, `cancel`, `remove`, `clear`, and a `change` event); `<webview>`'s per-page download properties, `clearCompletedDownloads`, `removeCompletedDownload` and `downloadschange` are removed.
- f3156a1: Emulated input (remote desktop, input sharing) on a desktop on a TTY now reaches the shell and the lock screen, as on a headless desktop. A headless desktop's monitors draw at their own scale, and emulated pointers land where they point on a scaled or rotated monitor.
- 40f5af3: The engine casts the desktop to Google Cast TVs: `domicile.googleCast` lists them, and casts to them and stops. `engineCast(domicile.googleCast)` in `@domicile-desktop/sdk/cast` is its backend, and the `Cast` bar item uses it, so it shows when a TV is near.
- ab2d2f0: The engine hands `Shell` the typed `Domicile` and an app's `main` the `AppDomicile`, built by the SDK's layer, which the engine bundles. Shells and apps no longer call `desktop()`/`appDesktop()`. The SDK drops `system()`, the portal watch helpers and `./appearance` from its public API; use the `Domicile` namespaces.
- 5955f66: On a headless desktop, input from a remote desktop app (EIS) reaches the shell and its lock screen, so the desktop can be driven and unlocked with no keyboard or mouse attached. Screen casts of a headless desktop now show the pointer.
- 401b0b4: `OZONE=headless` runs a full desktop with no display device or seat, such as on WSL2. Its monitors are virtual ones the shell adds, and screen casts show each one. Apps draw in shared memory, GL apps included.
- fccc784: Automatic brightness and a night light, as on macOS. The backlight follows the room's light from iio-sensor-proxy and learns from the levels the user sets. The night light warms every monitor from sunset to sunrise in the time zone's city, or on custom hours, with a switch in the brightness popover. Both are on by default and set in the Settings app's Shell page or under `shell_options`. Shells set the color temperature with `domicile.displays.setColorTemperature(kelvin)`.
- ca86667: A shell can add a monitor with no connector, which the desk extends onto and only a capture shows, with `system(domicile).addVirtualMonitor()`. Casting to a TV extends the desk this way.

### Patch Changes

- 494a3f0: Reading pixels back from a page's canvas no longer waits for the screen to refresh on a tty, so pages that read many canvases no longer freeze.
- c7af3d5: Each Google Cast asks the shell what to show, so Extend and Cast… work after an earlier cast; before, the engine silently recast its first pick. A cast to a TV of another shape is letterboxed in black, not green.
- b8bdff3: Casting or recording a rotated monitor shows the pointer upright, as it looks on the monitor, instead of turned with the panel.
- 06cf6dd: The homepage FAQ names the Chromium version and revision the engine is built on, read from the engine's pin, and says how a newer Chromium reaches you. `CHROMIUM_VERSION` holds the pin's version, and a check keeps the two in step.
- f23af29: Show the shell's pointer shapes (grab hand, resize arrows, link hand) on every monitor, not only the one hosting the desk page.
- da62acc: `distro/` and `distro-checks` merge into `packages/distro`. Files every distribution installs (session, launchers, portal, systemd targets, D-Bus service) move from `nix/` to `share/`; `nix/` keeps only the Nix modules.
- 17064a7: A browser window whose `<webview>` moves in the shell's document shows its page again where it lands. Before, the page stayed detached and the window froze, which happened when a window crossed monitors while being resized.
- a88ce23: The engine is a workspace package: its shell tests run in `test:shell`, and its checks against a built tree in `test:engine`.
- ecd3fba: An extension's `action.openPopup()` opens its popup in the tray, so Phantom's tray button opens Phantom. The SDK reports the request as `extensions.on("popup")`.
- 0e8c788: Extension popups size themselves as in Chrome: Blink's auto-resize, between 25x25 and 800x600. Phantom no longer grows wider on every layout, and Solflare gets its full 402x600. The tray shows a popup once its page has loaded, so it no longer opens narrow and then jumps. `contentWidth` and `contentHeight` report only for an `extensionpopup` view. `Popover` takes `withheld`, to lay a panel out before showing it.
- 62a671f: An extension's `sidePanel.open()` opens its side panel as a tiled window of its own, with no address bar, so Phantom, which opens in its side panel by default from 26.37, opens again. A popup an extension asks for opens under the icon that was clicked, on that monitor, not on the focused one; the tray state gains `clicked`.
- 7b48b3b: A page in a browser window is told the monitor it is on as its `screen`, not the box around every monitor. A fullscreen video that sizes itself to the screen is letterboxed instead of cropped.
- 901b871: The keystroke latency run divides by the display frame viz reports, not an assumed 60 Hz, and also reports `commit to present` from viz's presentation feedback. Its guard allows `commit to pixel` the probe's floor plus one frame, so a 120 Hz panel passes.
- b85d9bb: Name what keeps the screens on. A new `idle_holds` system call (`session.idleHolds()` in the SDK) lists the windows and applications holding idle inhibitors, and the bar's eye opens and names them. The compositor logs each change, and the input that restarts the idle clock when it was getting close to blanking or locking, naming the event and device for the browser's own input.
- 1931e3e: The night light warms an AMD laptop's screen as soon as it turns on, not only after the screen next blanks.
- 86d2d09: A native window growing under the pointer no longer flashes white at its new edges.
- b1041f8: The last package-specific scripts leave `scripts/`: `dev-shell` becomes a package the shells' `start:dev` runs, docs media capture moves into the site, `update-engine-release.sh` and the IDL check into the engine, and `smoke-compositor.sh` into the e2e harness.
- 8e980fa: Sites are told the browser is Google Chrome, in `navigator.userAgentData` and `Sec-CH-UA`. Akamai's bot check refused Chromium's brands on some sign-ins, such as Citi's.
- c55d65e: A native tooltip (an `<img title>`) on a desk with several monitors opens beside the pointer, on that monitor.
- fe9f571: A browser window's page no longer reads `hidden` for a moment when its window is shown or attached, so pages that refetch or animate on `visibilitychange` stay still.
