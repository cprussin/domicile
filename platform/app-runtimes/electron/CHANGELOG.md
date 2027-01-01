# @domicile-desktop/electron-host

## 1.0.0

### Major Changes

- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.

### Minor Changes

- d6c6ea4: An Electron app can print: `webContents.print()` opens the desktop's print dialog instead of ending the app.
- b60c599: Electron apps' main processes run on the engine's Node (`chrome` with `ELECTRON_RUN_AS_NODE=1`), as on Electron: Domicile no longer ships a Node of its own.
- 02eb7a0: Electron apps' main processes run on Node instead of Bun: Domicile ships Node 26 beside Bun (the builder stays on Bun). Apps get Node's own `module.registerHooks`, so an app's first start no longer reads every script it ships, and VSCodium's window opens about 0.25 s sooner. `net.fetch` reads `file:` URLs as Electron's does.
  
  `@domicile-desktop/sandbox/sandboxed-env`'s `nodeExecutable()` finds Node on PATH past the `node` that `bun run` puts first, which is Bun.
- 8afa27f: An Electron app the engine can't run doesn't open, instead of running on its own Electron: `domicile open --electron` shows a notification saying why. A host that fails or crashes shows one too.

### Patch Changes

- 3d875c0: AFFiNE opens and creates workspaces: an Electron app can send a message port through another one.
- 4a57b25: `session.setProxy` and `app.setProxy` reject in an Electron app that names a
  proxy, which Domicile doesn't use yet. They resolved, and the app's pages went
  out directly from an app that showed itself as proxied.
- d8ac6ef: An Electron app's own requests from its main process (`net`, `session.fetch` and `net.WebSocket`) send the app's user agent, as Electron's do. They named Node, which sites such as claude.ai refuse as a bot.
- 3c3ba97: An Electron app's `DownloadItem.getFilename()` gives the download's own name, as Electron's does, not its save path's, so Claude's downloads keep their names.
- 241b857: Looking at a browser window reads what its page notified, and an inbox's window what the inbox notified. An Electron app closes its notifications once one of its windows takes the keyboard.
- 3d1b3bd: An Electron app's `session.fetch` keeps the cookies each redirect sets and sends them on, and heeds `credentials`. `net.fetch` goes by the default session's cookies, and `net.request` by those of its `session`, its `partition` or the default session when given `useSessionCookies` or `credentials`. Its `end` and `write` take a callback in place of a chunk or an encoding, and a GET ended with an empty chunk goes out.
- f1fcbc6: An app still hears the screen lock and unlock, and monitors change, after the compositor restarts.
- 554ad62: An Electron app can hand what its page sends it to a worker, `structuredClone` or `v8.serialize`, as on Electron: it gets the page's messages, a port's, `executeJavaScript`'s result and the debugger's as plain objects of its own, not proxies, which a clone refuses. Bruno creates and saves requests.
- a6ceb92: An Electron app's `clearStorageData` clears the storages it knows and skips the
  rest, as in Electron, so signing out works in an app that still names
  `appcache`. One unknown name kept everything.
- 75998e4: An Electron window whose preload can't be read opens without it, and `preload-error` and the page's console say why, as in Electron. `app.getPath` answers `assets`, `cache`, `userCache` and `userDesktop`.
- 9ee8d10: The Electron host's start moves from `main.ts` to `run-app.ts`, so `main.ts` only makes the hand-offs of host power and the security gate holds only that.
- 1c53ccd: Looking at an Electron app on the engine reads every notification its process
  sent, also those it sends itself rather than through `Notification`, as Claude
  Desktop does: the host calls `Seen` on the notification server's
  `com.domicile_desktop.Notifications` interface.
- 24d7db7: What an Electron app's pages, preloads and main process send each other keeps its kind: a `Float32Array`, an `ArrayBuffer` or a `DataView` no longer arrives as a `Uint8Array`, and a `Map`, `Set` or `RegExp` crosses `contextBridge` instead of arriving as an empty object.
- 2243710: An Electron app's IPC with its pages, its message ports and `executeJavaScript` go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The schema generators now write the schema `true`, any JSON value, as `unknown`.
- dbdcf47: Electron apps that register an old-style `file:` handler, such as r2modman, show their own page instead of an error.
- 1107573: In an Electron app, an `about:blank` window its page opens takes a preload and
  Node.js only from `setWindowOpenHandler`'s options, as in Electron.
- d32fb6d: The runtime sandbox reports each use of code under the policy list the security gate files it under (`eval`, `loadsCode`, `native`, `exposesHost`, `patchesShared`), and a file's entry in one list grants only that list's uses. A `Worker` that runs code rather than a file counts as `eval`. Electron's swap of Node's `_resolveFilename` for an app's `module.registerHooks` now happens in its hand-off file, under `patchesShared`.
- 68d804f: Blanking the screens no longer tells Electron apps that their displays are gone.
- e7635d3: Apps made for castLabs' Electron, which has Widevine, open, such as TIDAL Hi-Fi: `components` is there, always ready.
- e289db2: An Electron app's radio menu item unchecks the rest of its group when the app checks it, and a `MenuItem` in a template stays the app's own, so later changes to it show.
- 822efca: An app's tray icon comes back after the compositor restarts.
- c0ef8aa: An Electron app's menu bar, popup menus and message boxes go to the engine as lines its schema names, so the engine reads them with the generated reader rather than a parser of its own. The wire's C++ generator now declares ahead a struct that a list in it holds, as a menu entry holds its submenu.
- 39ab528: An Electron app's sign-in and certificate questions, and its answers, go both ways as lines the wire's schema names. A certificate travels as its chain, leaf first, and electron-host nests it into Electron's `issuerCert` for the app.
- a317534: An Electron app's utility processes (VSCodium's extension host among them) take about 11 MiB less memory each: they check their environment by hand instead of loading zod, which the runtime sandbox makes costly.
- 68d804f: Quitting an Electron app closes its windows first, so an editor asks about unsaved files and saves its state. The app stays open when one of its windows does, or when it prevents `will-quit` to finish its shutdown.
- f1f12a6: An Electron app's permission request handler and downloads go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too.
- ddafa71: Lockdown keeps `RegExp.escape`, so Claude Desktop 19's main process starts under the sandbox.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- 68d804f: An Electron app whose listener throws still gets the engine's other messages, the desktop's display and lock changes, and its start: pages no longer load forever, a `ready` listener that throws no longer closes the app, and a `suspend` listener that throws no longer delays every later sleep.
- 68d804f: An Electron app that cuts a title or message in the middle of an emoji keeps running, with `�` in place of the half.
- 549119e: VSCodium runs on the engine. Electron apps' mains get `original-fs` and `module.registerHooks` (resolve hooks for `require`), and VSCodium's schemes register from the engine's first start. `domicile open --electron` follows wrappers into an app's own `sh` launcher, says when one exits without starting a program, and kills whatever following them started.
- fa20b78: An Electron app that hears `net.request`'s response with a callback gets it, so VSCodium's extension search finds extensions.
- 0f29d4d: In an Electron app, a `loadURL` that another load or a link replaces rejects
  with `ERR_ABORTED`, as in Electron. It resolved once the other page loaded.
- 7e55522: An Electron app's page input, sound, menu-shortcut and user-agent requests, and what the engine says of its page (console messages, preload errors, cursors, held keys and mouse events, input events and the rest), go both ways as lines the wire's schema names. The engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator gives each struct a member-by-member `==`.
- aaea8da: An Electron app's `win.focus()` or `webContents.focus()` asked before it heard
  it lost the keyboard is refused, so Claude Desktop stops taking its window back
  from a tab the user just picked in its group.
- 2dcc77a: Electron apps find the same APIs as on Electron's own Linux build. Some it has, such as `app.accessibilitySupportEnabled`, were missing or answered nothing, and the log said Electron lacked them. macOS and Windows calls it lacks, such as `app.hide()`, did nothing rather than not being there.
- e0c3bb5: `net.fetch` and `session.fetch` in an Electron app reach the scheme the app itself handles.
- 72f64f7: The Electron host spells out the options of each program it runs, so the security gate can tell they set no `PATH`.
- 68d804f: An Electron app's `loadURL` to a `#fragment` resolves, one that turns into a download rejects, and `executeJavaScript` runs after either.
- 2342f0a: A window an Electron app's page opens takes the `webPreferences` Electron gives
  it.
- 68d804f: A page of an Electron app gets an error when its `sendSync` listener throws or an `invoke` answers with what can't be sent, instead of waiting forever. Messages on a channel named `error` arrive.
- 7c1bae7: The package no longer ships its test fixtures: the fake desktop bus, which starts `dbus-daemon`, and the fake engine.
- 567ec1c: In Electron apps, a page's title is told apart from its window's, a group of
  menu radios starts on its first, and a wireless mouse's battery no longer counts
  as the computer's.
- 3e5e3ff: Electron apps on Domicile:
  
  - A message box shows when the app has hidden its windows, such as to its tray.
  - An app whose `quit` listener throws still exits.
  - `net.request` says when the connection is lost partway through a response, and tells of each redirect with its headers.
  - A program kept beside the app's archive stays executable.
  - A session hears of the spelling dictionaries already loaded when the app starts.
- 5964836: An Electron app hears `display-added` only for displays that come after it starts, and `getDisplayNearestPoint` gives the display a shared edge belongs to. `shell.trashItem` keeps a file already in the trash without its trash info. A sign-in or certificate listener that throws no longer leaves the page waiting, a `webRequest` filter matches a default port or an IPv6 host, and `utilityProcess` sends a message as it was when posted.
- 0c61d96: The Electron socket's window and navigation lines come from one schema in app-host-electron: its request types and event parsers, and the engine's reader and writer of the same lines, are generated from it rather than each side keeping its own copy. A request with a missing field is refused with the path of what is missing.
- 8bf1389: An Electron window made with `show: false` shows when the app maximizes or minimizes it, as in Electron. `app.focus()` focuses the app's first shown window and leaves hidden ones hidden. Reload loads a page at an address with a `#` again, and Force Reload skips the cache.
- 4521f7e: Electron apps read `powerMonitor.onBatteryPower` fresh each time, instead of the value it had when the app started.
- 67541c4: Sandboxed package code needs a `native` grant for `Bun.file` and `Bun.write` of a local file by name, which could reach the process's own files under `/proc`; `fs` checks those instead. The Electron host serves and logs files through `fs`.
- 3cc90d9: `nativeImage` reads the pixels of a 4K PNG in about half a second instead of four, while the app's main process waits.
- fe30a38: An Electron app gets Electron's behavior where it closed, hung or saw an error:
  
  - A permission, `webRequest`, `login` or certificate callback given `null` or another value that isn't a boolean is read as Electron reads it.
  - A page's request fails when its `protocol` handler answers with no response, or its path has a stray `%`.
  - `session.fetch` drops a cookie the engine refuses and gives the response, and keeps a redirected response's cookies for the site it came from.
  - `net.request` with `redirect: "manual"` follows a redirect when the app calls `followRedirect()`, and otherwise fails.
  - `net.isOnline()` answers when a network link goes away or the bonding module is loaded.
  - A message sent to a utility process as it dies is dropped.
- 2b17aa3: An Electron app's `app.getLocale()` is the language of Chromium's own text, `de` for `LANG=de_DE.UTF-8` and `en-US` for `C.UTF-8`. `getPath("logs")`, `"sessionData"` and `"crashDumps"` follow `userData` until the app sets them, and `app.exit()` says `quit` with its code.
- 6b002e5: The buttons of an Electron app's message box no longer show the `_` that marks their key, as in "Do_n't Save".
- e011b27: An Electron app's page calls, and the results and DevTools events that answer them, go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. The C++ wire generator carries a JSON object open to any key as a `base::DictValue`.
- 68047f6: WebTorrent opens: an Electron window takes the page methods it forwards, such as `send` and `reload`.
- 2af23a9: An Electron app's sandboxed window with `contextIsolation: false` opens, as Figma for Linux's does. Its preload runs in its page's own world, as Electron runs it.
- 68d804f: An Electron app reads an empty clipboard after two seconds when the app that owns the copy has hung, instead of hanging with it.
- eda66f0: OpenCode reaches its own server: an Electron app's `webRequest` listeners hear which frame each request comes from.
- 081b56f: VS Code's extension host and shared process start under Domicile's Electron: a utility process gets Electron's `net`, and SES lets a function's own `apply` and `call` be set.
- fe30a38: An Electron app opens when its archive holds symlinks, or when its `main` names a script without its extension or a directory.
- bf2bb87: What the engine says of an Electron app's sessions (session call results, cookie changes, preconnects, service worker changes, loaded dictionaries and GPU updates) are lines the wire's schema names, so every line the engine sends an Electron app now is. A service worker's changes come as `service_worker_running_status`, `service_worker_registration_completed` and `service_worker_console_message` rather than one `service_worker` line. electron-host checks the cookies `cookies.get` gives against the schema. The zod generator reads an `int64` integer.
- 04e0e64: An Electron app's protocol handlers and `session.webRequest` listeners go both ways as lines the wire's schema names: the engine reads and writes them with the generated reader and writer, and electron-host's types and parsers for them are generated too. A protocol answer the schema refuses still fails the page's request it names.
- 9091390: What an Electron app's page sends on a message port is only ever data: a page can no longer name another port in it, such as its preload's own.
- 4f6c99c: Off the journal, the Electron app host leaves its debug lines out, and says
  the engine's refusals as its own errors.
- 9198607: A file an app's protocol handler fetches is handed to the engine to read rather than streamed through the host.
- 330a48e: A browser window gives the keyboard back to the page or Electron view that had
  it, and a view's `webContents.focus()` asks for the keyboard in that view.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 0f3235c: An Electron app's `findInPage` goes on to the next match with `findNext: false`, and starts a new search with `findNext: true` or without it, as Electron does.
- 91fdd54: A program started without an environment of its own counts as reading every variable (`env` `{}`), as the runtime sandbox will count it. The Electron runtime starts its desktop programs from one file, and the policies list each start that inherits the environment.
- 0f3235c: On Node, Electron apps read clipboard images over 1 MiB, their WebSockets hand over binary messages as Buffers by default, and `net.fetch` takes a `URL`.
- da16bdb: Two launches of an Electron app at the same moment leave one running, rather than two on the same data, and the one that stays hears of the other.
- 858ec7c: An Electron app's utility process gets every message sent before its module listens on `process.parentPort`, as on Electron. A module that listened after it loaded lost them, and one that awaited its first message as it loaded never started.
- 51f4b71: A page loads when its Electron app sets a response header written over several lines, and an app's download with a relative save path is saved in the app's working directory. Both used to wait forever.
- b1d0b75: An Electron app's helper processes end when the app's main process is killed or crashes. VSCodium's extension host stayed behind, using most of a processor core and over a gigabyte of memory.
- e9f60a5: An app that keeps sign-ins in your keyring, such as one started with `--password-store=gnome-libsecret`, asks you to make a keyring when you have none, instead of forgetting them at every start.
- 737aee0: The sandbox finds a program on the startup PATH itself, skipping relative folders, from the file's own mode and `fs.constants` as they were at start, and the console spy for tests needs no handle on `console`, so neither hands a host object on. The Electron host's hand-offs of host power to the app (the `node:module` copy with `registerHooks`, `original-fs`, `process`'s members and its uncaught-error listeners) each live in `host-hand-offs.ts` and do nothing else, the sandbox reads the host's globals in `host-globals.ts` alone, the procedural cosmetic filters read the page's window as `window`, and test support adds `onElement` for a patched element method that hands on no `this`.
- 014cd90: An Electron app that streams a file or video to its page through its own protocol sends it as fast as the page reads it, and stops when the page leaves. It used to send everything at once, which the engine kept in memory, and went on after the page left.
- c1b2a01: Extensions run in Microsoft's builds of VS Code 1.100 to 1.109, whose release build mangles the names of its private members, instead of hanging their extension host.
- e979830: A full disk or a crash no longer cuts short what's saved of remembered agents, remote desktop grants, apps that start at login and apps' own URL schemes, and a file the disk fails to give no longer signs every web agent out or changes the desk's web address.
- 3e5a295: An Electron app's session calls (cookies, storage, caches, the user agent, DNS and shared dictionaries) go to the engine as lines the wire's schema names, read with the generated reader, and electron-host's type for them is generated. The C++ wire generator reads and writes a tagged union flattened into a line, as a session call's `method` is.
- 3de1af4: What an Electron app's page sends as it leaves comes from that page. `senderFrame` named the page that replaced it, so an app that checks who sent a message trusted the wrong site.
- b1d6ba3: More of Electron works in apps: the zoom, developer tools, spelling and About menu roles in any case, `loadFile`'s options, `loadURL`'s user agent, a window's `title` property, `setSSLConfig`, an app given as its own directory, and more kinds of PNG. An app told to stop with SIGTERM, SIGINT or SIGHUP quits, closing its windows first.
- 8de878a: Code reaches the page's globals by name instead of handing them around: a
  logger calls the console, the shell reads its pixel ratio and the history
  app listens for focus on the window directly, and an Electron app's
  `app.commandLine` reads the command line it was given. Nothing changes in
  what is shown or read. A read of a member Electron's typings don't list,
  on an object an Electron app gets, no longer logs a warning.
- 821aa9e: An Electron app may build its windows as a class of its own on `BrowserWindow`, as Aonsoku does: the runtime sandbox refused the host's own setup of them.
- 799cd30: Claude Desktop 19.56994 opens: the sandbox knows an app's files that the app loads with its own loader. An app that hides its own output still says in the log why it didn't open.
- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- 82d580e: A radio group in an Electron app's menu holds every radio between two separators, as in Electron, also with other items among them. Such a group showed two radios checked.
- 95878f9: Electron apps:
  
  - A window opened by a page's `window.open` has `webContents.opener`, the opening window's main frame, until that window closes. A noopener window, a link's, a middle click's and a window the app made have `null`, as in Electron.
  - `session.setPermissionCheckHandler` works: a page's permission checks (`navigator.permissions.query`, `Notification.permission`, device labels) read the handler's answers. The engine can't wait for the app, so it answers from the handler's last answer for the page's origins, and a changed answer is seen one check late.
- 4c7511d: Webviews, such as an extension's page or a Markdown preview, open in editors built on an older VS Code.
- 05b7917: An Electron app's `webContents.setZoomLevel` and `setZoomFactor` zoom its page,
  `WebContentsView.setBackgroundColor` colors its page's background, and a
  frame's `origin` is the one the engine committed, `file://` for a file.
- 9f863ac: Make `SubFrame` extend `EventEmitter` like `WebFrameMain`, so `frame-created` listeners can call `frame.once(...)` / `frame.on(...)` without throwing (fixes Vencord/Vesktop).
- f9d3f9f: VS Code's ES module extensions (its built-in GitHub one) activate under Domicile's Electron: an import of a package Bun can't find, such as `vscode`, goes where the app's `module.registerHooks` resolve hook answers.
- c900a85: `dialog.showMessageBoxSync` and `showErrorBox` show their box and wait for it, instead of throwing. Apps whose pages use Node.js, such as Joplin and Teams for Linux, run, and an app's main gets `electron` under each of its names. A window with `webviewTag` has `<webview>`, which Zulip and Wire show their pages in.
- b169033: An Electron app reads the clipboard with wl-clipboard 2.2.0 and later: a type the copy doesn't hold gives an empty image, string or buffer instead of an error. Text read as a `ClipboardItem` or with `readBuffer` gets no newline added.
- fe30a38: An Electron app opened twice while it starts for the first time keeps all its files. Its extracted copies under `~/.cache/domicile/electron` are deleted once it hasn't started from them for 30 days, such as those of versions since updated.
- 412f766: Bytes an Electron app's page sends over IPC are alone in their ArrayBuffer, as in Electron. An app that reads or saves `bytes.buffer` gets those bytes, rather than a larger buffer with other data in it.
- 96b06ae: The desktop's error log no longer fills with a shell's ResizeObserver loops and `[object Object]`, and Electron apps follow logind on the system bus. `easeHeight` starts easing as a popup's content changes, before layout, rather than resizing it while a ResizeObserver answers; the SDK's `logger` writes objects as JSON and errors as their stacks; electron-host waits on the bus with `GetId`, which the system bus's policy allows, not `Peer.Ping`.
- 3de9102: A click on an Electron app's tray icon reaches the app at once: the tray converts the app's icon once per image, when the desktop reads it, instead of on every click and read.
- 851be50: An Electron app's hidden menu items keep their shortcuts, as in Electron: `appMenuShortcuts` from `@domicile-desktop/sdk/app-menu-shortcuts` reads them for `acceleratedBy`. `CmdOrCtrl+Plus` matches Ctrl+Shift+= on a US keyboard, and an accelerator such as `CmdOrCtrl+?` works and shows its keys.
- ddbe7b2: An Electron app's main process sees `process.versions.chrome`, the engine's full Chrome version, as Electron's does. Claude desktop 18.19841.1 reads it as it starts and crashed without it.
- 8b9856a: What an Electron app answers through `registerStringProtocol`, `registerBufferProtocol`, `registerStreamProtocol` and their `intercept` forms is HTML in UTF-8 unless the answer says otherwise. An `error`, or a file that isn't there, fails the request instead of answering 404 or 500. `registerHttpProtocol` sends the page's method and headers, and `uploadData`.
- 63aab6f: A file an Electron app's protocol handler fetches keeps its Content-Type, so VSCodium's workbench loads on a fresh start instead of stopping at its splash.
- 691d2c7: An Electron app's `nativeImage` is empty for a picture that isn't a PNG or a JPEG, as Electron's is, instead of throwing. Antares, which passes the address of a file as a `data:` URL for its icon, opens.
- 4366ec8: An Electron app's own schemes can have service workers (`allowServiceWorkers`), so VS Code's webviews load. The worker's script, its updates and what it loads come from the app.
- ac077c0: An Electron app can send both ends of one `MessageChannelMain` away, one to a window and the other to a utility process, and the host relays between them, as VSCodium does to start its extension host. Before, the second end threw "a MessagePortMain goes elsewhere once".
- 68d804f: An Electron app takes messages of tens of megabytes from its pages without freezing, and lets go of its finished downloads.
- c441cdf: Bytes an Electron app sends over IPC, or a page sends it, arrive as bytes, so VSCodium's window gets past its splash.
- 8d80454: The security gate counts network and code-running calls off any object.
- f584359: An Electron app's `render-process-gone` gives Electron's reason (`killed`, `oom`, `clean-exit` and the rest) and the exit code, not always `crashed` and 0, and `app` hears it too. The engine logs each page process that ends.
- 978d72a: An Electron app's `nativeImage` keeps the `scaleFactor` it is given, `createFromPath` reads `icon@2x.png` and its like beside `icon.png`, and `toBitmap` and `toDataURL` give the picture for the scale factor asked for. A tray icon uses the largest. `createFromPath` gives an empty image for a file it can't read, such as an SVG, instead of throwing.

## 0.1.0

### Minor Changes

- 394ecc7: Electron apps can pop up menus (`Menu.popup`), as Claude's menu button does: the shell draws the app's menu where the button was pressed, with the same look as the app's menu bar, and the entry chosen runs in the app. Shells read a window's popup menu from `popupMenu` (`appPopupMenu` in `@domicile-desktop/sdk/app-menu`) and answer it with `domicile.browser.answerPopupMenu`.
- 6731303: An Electron app's pages can `sendSync` and share message ports with it. A page's `sendSync` gets the first `returnValue` an `ipcMain.on` listener sets, and fails when nothing listens. `MessageChannelMain` and `MessagePortMain` work in the main process, `webContents.postMessage` sends ports to a page, and a page's `postMessage` reaches `ipcMain` listeners with its ports in `event.ports`. A port shared with a page closes when its page goes.
- 2794947: Electron apps can make their windows fullscreen (`setFullScreen`), and they read and hear what the shell makes them (`isMaximized`, `isFullScreen`, `maximize`, `enter-full-screen` and the rest) instead of a window that always reads as normal. Shells read what an app asks from a window's `wantsMaximized`, `wantsMinimized` and `wantsFullscreen`, and report what they made it with `domicile.browser.setWindowState`.
- 875d553: Electron apps' `Notification`s show on the desktop as the app's, on its notification server. Clicks, buttons, inline replies and closing reach the app as `click`, `action`, `reply` and `close`, and a notification shown again updates in place. The host now also needs the desktop's notification server on the session bus.
- 0bc17bc: Electron apps on the engine get `webContents.debugger` on a DevTools client of their own, and `takeHeapSnapshot`, `savePage` as MHTML, `insertText`, `stop`, `scrollToTop`, `scrollToBottom`, `getPrintersAsync`, `setImageAnimationPolicy`, `setWebRTCUDPPortRange`, `forcefullyCrashRenderer`, `saveVideoFrameAs` and `webFrameMain.collectJavaScriptCallStack`. A window that asks to be drawn offscreen is unsupported, so the app runs on its own Electron.
- 18bc609: An Electron app's windows run their preloads and talk to its main process. `webPreferences.preload` is sent to the engine with the window, `ipcMain.on`, `handle` and `handleOnce` answer the pages' `ipcRenderer`, and `webContents.send` reaches them. A window that asks for Node.js in its page (`nodeIntegration`, or `contextIsolation: false`) fails loudly, since the engine doesn't give a page Node.js.
- 17236a3: Electron apps hear `session.cookies`' `changed` event, so Slack finishes signing in after "Open Slack" on its website.
- d5f34b4: Electron apps get `nativeImage`. It reads PNGs and JPEGs from files, buffers, bitmaps and `data:` URLs, and turns PNGs into PNG bytes, `data:` URLs and BGRA bitmaps, resized or cropped. A JPEG is kept as it came: it can't be resized, cropped or turned into a bitmap, and saying so is an error.
- e496597: Electron apps get `shell` and `nativeTheme`. `shell.openExternal` and `shell.openPath` open links and files with `domicile open`, and `shell.showItemInFolder` opens the item's folder. `nativeTheme` follows the desktop's color scheme and contrast from the settings portal, and an app's `themeSource` overrides `shouldUseDarkColors`. The host now needs the desktop's session bus, and says so when `DBUS_SESSION_BUS_ADDRESS` is not set.
- a77b1e0: Electron apps whose windows ask for Node.js in their pages (`nodeIntegration`, or `sandbox: false`) now run on Domicile's engine instead of falling back to their own Electron. Such a page gets its own unsandboxed renderer with Electron's Node in it, as Electron gives it; every other page stays sandboxed.
- 4f7905e: Give Electron apps `utilityProcess.fork`: the module runs in a child process of the same runtime, with `process.parentPort`, and `MessageChannelMain` ports sent to it carry messages both ways.
- 6e41263: `BaseWindow`, `View` and `ImageView` work, as do views nested in views, `setContentView` and a `BrowserWindow`'s own `contentView`. `flashFrame`, `setIgnoreMouseEvents` and `setShape` reach the shell instead of doing nothing, windows hear `app-command` from the mouse's back and forward buttons, and `getMediaSourceId` names a window that `getUserMedia` captures.
- c029ccf: An Electron app's `protocol.handle`, `session.fromPartition` and `loadFile` work on Domicile's engine. Each session serves `file:` from the app's mirror until the app handles `file:` itself, a window opens in the session its `webPreferences.partition` or `session` names, and a handler's `Response` streams back to the page. `protocol.registerSchemesAsPrivileged` keeps the app's schemes for the engine's next start.
- 202f8a5: An Electron app's `webContents` hears its page: `console-message`, `preload-error`, `unresponsive` and `responsive`, HTML fullscreen, media and sound (`audio-state-changed`, `isCurrentlyAudible`), favicons, `update-target-url`, `zoom-changed`, `did-change-theme-color`, `cursor-changed`, `preferred-size-changed` and `content-bounds-updated`. `before-input-event` and `before-mouse-event` can cancel the page's input, `input-event` hears it, and `sendInputEvent` sends it. `setAudioMuted`, `setUserAgent` and `setIgnoreMenuShortcuts` act on the page instead of doing nothing.
- 4a4f057: Electron apps on the engine behave more like their own Electron:
  
  - Closing a window asks the app first, so an app that closes to its tray, as Slack and Element do, keeps running there instead of quitting.
  - `win.hide()`, `win.show()` and `show: false` hide and show a window, its page still running. The engine lists a hidden window with `isHidden`, and Manganese keeps it off every workspace until its app shows it.
  - A window's own title (`setTitle`, or `page-title-updated` prevented) is the one the desktop shows, so Claude Desktop reads "Claude", not "index.html".
  - `ipcRenderer` is an EventEmitter, so `ipcRenderer.emit` reaches the preload's own listeners. Element's preload calls it as it starts, and showed "Unable to load config file" without it.
  - Manganese draws an app window with its app's icon, in its title bar and in the screenshot and screen cast pickers, instead of its page's.
  - A window has the properties Electron gives for what its methods set: `autoHideMenuBar`, `menuBarVisible`, `fullScreen`, `resizable` and the rest, and its page `audioMuted`, `backgroundThrottling` and `userAgent`. Element reads `autoHideMenuBar` once its page loads.
- 04a318b: Electron apps get `Tray`. A tray icon shows in Domicile's tray with its image and tooltip, its context menu opens from the icon and clicks go back to the app, and `destroy` takes the icon down.
- 37ee4c2: Electron apps get `safeStorage`, compatible with Electron's on Linux: the key comes from the same Secret Service entry, so data an app saved while running on its own Electron still decrypts.
- eeb828a: Electron apps can share the screen. `desktopCapturer.getSources` gives one source the desktop's share picker stands for, as Electron does under Wayland, and a page's `getUserMedia()` with `chromeMediaSource: "desktop"` opens that picker, with the source's sound when asked. `session.setDisplayMediaRequestHandler` is accepted, and `getDisplayMedia()` opens the same picker, as Electron's `useSystemPicker` does.
- c5712b3: Electron apps on the engine get `webContents.executeJavaScript` and `webContents.mainFrame`, a `WebFrameMain` for the page's one frame. Claude Desktop calls both as it starts, and ran on its own Electron for want of them.
- 5624646: A `Session` has `cookies` (`get`, `set`, `remove`, `flushStore`), `clearStorageData`, `clearCache`, `setUserAgent` and `getUserAgent`, each on the engine's `session_call`s for that session's partition.
- d01b59f: Electron apps' menus reach the engine as each window's menu bar: `Menu.setApplicationMenu`, `win.setMenu`, `removeMenu`, `autoHideMenuBar`, `setAutoHideMenuBar` and `setMenuBarVisibility`. A click on the bar runs the entry for the window it was clicked in.
- babc6f1: Electron apps get `dialog`'s file dialogs: open and save dialogs, and their `Sync` versions, go through Domicile's file chooser. Message boxes throw for now, saying they need a dialog the shell draws.
- 6fb921e: Add `electron-host`: runs an installed Electron app's main process with a stand-in `electron` module (`app` identity, paths and lifecycle), from a mirror of its resources with every asar extracted.
- 631f98c: Electron apps can use views. `WebContentsView` and `BrowserView` open as views, and a window's `contentView.addChildView`, `removeChildView` and each view's `setBounds` and `setVisible` place them in the window for the shell to draw. `BrowserView`'s `setBrowserView`, `addBrowserView`, `setTopBrowserView` and `setAutoResize` work as in Electron. A window's `getContentBounds`, `getBounds` and `getSize` read the size the shell gave it, `resize` fires as it changes, and `BrowserWindow.fromWebContents` finds the window holding a view's page.
- 3d4b329: An Electron app's `setWindowOpenHandler` decides on its pages' new windows (`window.open`, `target="_blank"`, a middle click) before any opens. A denied window opens nothing, so a link the app hands to `shell.openExternal` opens in the user's browser with their sign-ins, not in the app's storage; an allowed one is a new `BrowserWindow` of the app, and `did-create-window` fires. `electron.profiles`, `domicile open --electron --profile` and the guess that sent noopener links to the browser are gone.
- a188e78: `domicile idle-time [--json]` prints how many seconds nobody has used the desktop. Electron apps read it for `powerMonitor.getSystemIdleTime` and `getSystemIdleState`, so Slack and the like can mark you away.
- 689c56a: `domicile open --electron <entry|path> [-- <command>...]` runs an installed Electron app on the desktop's engine instead of the Electron it ships. It follows the app's desktop entry, through the wrapper scripts packages put around Electron, to the app's `app.asar`, and runs it with `electron-host`, which now ships with Domicile. An app whose page needs Node runs on its own Electron instead, with a notification saying so.
- 46b1eed: Electron apps get `Menu` and `MenuItem`. `Menu.buildFromTemplate` builds menus with Electron's role labels and accelerators, role menus such as `editMenu`, checkboxes, radios, icons and submenus, and changes to a menu are heard by what draws it. `setApplicationMenu` and `getApplicationMenu` keep the app's menu; the menu bar and the tray that draw these come next.
- f60deb1: A `Session` has `setPermissionRequestHandler`: while it has a handler, the engine asks it about the session's pages' permission requests, and the page gets its answer. `setPermissionCheckHandler` is taken but not consulted yet, and says so once on stderr.
- 7bef546: `electron-host` connects to the engine's Electron socket (`DOMICILE_ELECTRON_SOCK`) as the app, named by its `desktopName`, and its `BrowserWindow` opens, loads, focuses and closes app windows there. A window takes its page's title, is ready to show once its page loads, and the app quits with its last window unless it listens for `window-all-closed`.
- 0d72a18: Electron apps on the engine control their pages: `insertCSS`, `executeJavaScriptInIsolatedWorld`, `reloadIgnoringCache`, `capturePage`, `printToPDF`, device emulation, frame subscription, `copyImageAt`, `copyVideoFrameAt`, `adjustSelection`, caret browsing and the WebRTC IP handling policy. Windows have parents, modals and `setEnabled`, and `getProcessId`, `isWaitingForResponse` and the frame lookups (`webContents.fromFrame`, `webFrameMain.fromId`, `fromFrameToken`, `focusedFrame`) answer from the page.
- 08d5c17: `dialog.showMessageBox` shows an Electron app's message box over its window, drawn by the shell, and resolves with the user's answer and checkbox. With no window named it goes over the app's most recent one; with none open it rejects. `showMessageBoxSync` still throws, as it can't wait for the shell.
- 518ca8c: An Electron app's `session.webRequest` listeners work on Domicile's engine. `onBeforeRequest` may cancel or redirect a page's request, `onBeforeSendHeaders` may replace its headers, `onHeadersReceived` may cancel it or replace the response's headers and status line, and the other events hear how each request went. Filters take Chromium's URL patterns and resource types, and a listener's answer keeps only what its event may change, as in Electron.
- fbefc2e: Electron apps get `clipboard`: text, HTML, RTF, images and raw formats, from the clipboard or the primary selection, through `wl-paste` and `wl-copy`. Writing several formats at once throws for now, naming them.
- cda79ce: An Electron app's own schemes (`app://` and the like) now reach the engine. When an app registers a scheme the engine doesn't have yet, `electron-host` keeps it in `$XDG_STATE_HOME/domicile/electron-schemes.json` and the app runs on its own Electron this time; from the next engine start, `domicile` registers every kept scheme and the app runs on the engine.
- d405cb2: Electron apps now draw their own right-click menus, as on Electron: a page's context menu reaches its app as webContents `context-menu`, so Claude Desktop's, Slack's and Element's menus show.

### Patch Changes

- 90f6e38: Electron apps can trash files, ring the bell, intercept and serve their protocols from directories, use the async `safeStorage` calls, Electron 44's `ClipboardItem` clipboard and `clipboard.selection`, `session.fromPath`, `nativeImage.addRepresentation`, `TouchBar`, and more of `MenuItem`, `Notification`, `BrowserWindow`, `WebContents` and `WebContentsView`, which handed the app back to its own Electron or read as `undefined` before.
- 00b45bb: Electron apps hear their pages' navigations, as Electron's `did-start-navigation`, `did-navigate`, `did-fail-load` and the rest, and `will-navigate`, `will-frame-navigate` and `will-redirect` can stop one. A `beforeunload` that asks to stay asks the app's `will-prevent-unload` instead of the shell. `navigationHistory.restore` and `removeEntryAtIndex` work.
- 9360f0a: An Electron app's main process runs on past an error nothing caught, as on Electron, and logs it as an error. Before, the app exited.
- 96c45d2: An Electron app's sandboxed preload gets the rest of Electron's `electron` module: `webFrame` (the main frame, with `frameToken`, `top`, `insertCSS`, `removeInsertedCSS` and the zoom), `crashReporter`, and `webUtils` and `nativeImage`, whose calls say they don't work yet. Its `process` has `isMainFrame`. A window's `webPreferences.additionalArguments` reach its page's `process.argv`, which the host sends as `open_window`'s `arguments`. Claude's preloads need all of these: without them they set up nothing, and claude.ai showed its web layout.
- d765a9f: An Electron app's sessions fire `preconnect` and `spellcheck-dictionary-initialized`, emulate network conditions with `enableNetworkEmulation`, and keep their code cache where `setCodeCachePath` says. The app fires `gpu-info-update`, and has Electron's main-process `WebSocket` and `contentTracing.enableHeapProfiling`.
- 9c91e5f: Electron apps hear the machine suspend, resume and shut down from logind, held off with delay locks as Electron takes them. `systemPreferences.getAccentColor` and `accent-color-changed` follow the settings portal's accent, and `net.isOnline` reads the links Chromium does. `app` says `browser-window-created`, `browser-window-focus`, `browser-window-blur`, `session-created`, `will-finish-launching` and `child-process-gone` for utility processes, and `webContents` says `ipc-message` and `ipc-message-sync`. A `net.request` to a `host` with a port reaches that port, and an aborted response says `aborted`.
- 1eb4799: An Electron app's sandboxed preload gets `process.versions.electron` and `process.resourcesPath`, which the host now sends in `hello` for every page, not only Node's. `webFrame.insertText` types at the page's focus, `webFrame.setVisualZoomLevelLimits` sets pinch zoom's limits, and the rest of Electron's renderer `process` (`contextId`, and calls such as `getCPUUsage` that say they don't work yet) is there, so a preload no longer finds `undefined` where Electron has an API.
- e713589: An Electron app hears its pages' `login`, `certificate-error` and `select-client-certificate` and answers them, and a `ClientRequest` hears `login`; a sign-in no listener takes still asks through the shell. Sessions gain `clearData`, `clearAuthCache`, `clearCodeCaches`, `resolveHost`, a working `preconnect`, `getStoragePath` and `storagePath`, the shared dictionary calls, `registerPreloadScript` and its kin, and a `serviceWorkers` that knows the running workers and fires their events.
- 52f6db0: The coverage test lists every member that answers a constant, and `stubs.json` files each one as a lie apps act on or an honest answer, with why.
- 1c10866: A read of a member Electron's typings don't list, on a window, `webContents`, session or other object an Electron app gets, logs a warning naming it once.
- 607db5b: An Electron app's downloads go where its session's `will-download` says, and its `DownloadItem` hears how they go, so Slack's downloads save instead of sitting as hidden temporary files.
- 8d7f633: `webContents.getLastWebPreferences()` returns the page's webPreferences with the defaults it runs with. Slack calls it on every new window, and its window never opened without it.
- 633cf63: Electron apps log under their entry's name instead of `domicile`, and `electron-host` gives its own lines their priority: an Electron API Domicile lacks is a warning, one Electron lacks on Linux is a debug line. `domicile` run by a binding logs as `domicile-cli`, and the screen recorder's encoder is a debug line instead of an error.
- f4eb183: electron-host's Electron surface covers Electron's newest releases, not only those up to the version it follows, and a weekly job opens a pull request when a new Electron changes it.
- 3e08ff0: An Electron notification with a reply but no `replyPlaceholder`, as Slack's, labels its reply "Reply" instead of leaving it blank. Manganese labels any unlabeled reply "Reply".
- 2f0afb2: Electron apps' pages get Electron's user agent (`Name/1.2.3 Chrome/… Electron/…`), and `app.userAgentFallback` and `session.getUserAgent()` give it, so apps such as Claude tell they run in Electron. A page's `dom-ready` comes at its DOMContentLoaded.
- ad9cd24: Electron apps can call `webContents.canGoBack()` and Electron's other older history methods, so Element no longer falls back to its own Electron.
- a77b1e0: An Electron app's IPC events name the page's main frame as `senderFrame`, so Slack answers its window's page and opens.
- 4fc31d6: Electron apps can edit and search their pages. `webContents.undo`, `redo`, `cut`, `copy`, `paste`, `pasteAndMatchStyle`, `delete`, `selectAll`, `unselect`, `centerSelection`, `replace` and `replaceMisspelling` now work, and so do the Edit menu's roles, which used to fail when clicked. `webContents.findInPage` searches the page and answers with `found-in-page`, as in Electron, and `stopFindInPage` ends the search.
- 725efb5: Claude Desktop's Full Screen, chosen from the menu it pops up from its own title bar, works on the engine: an Electron window is the focused window while an entry chosen from its popup menu runs, as on Electron.
- b07d40e: electron-host's Electron surface lists what a preload can reach, and its coverage check measures the engine's preload against it.
- 7d6b0e0: Slack on the engine signs in again: a sandboxed Electron preload's `process` is an EventEmitter that says `loaded`, `document-start` and `document-end`, as Electron's does. Slack's preload threw without it and never exposed its `desktop` bridge.
- 5a5570a: Apps known to need Node in their pages (Signal, Teams for Linux, Zulip, Joplin) go straight to their own Electron instead of failing on the engine first.
- 2c1af75: An Electron app's `userData` directory exists before its main runs, as in Electron, so its first writes there succeed.
- 47a9f98: Claude Desktop's View > Full Screen works on the engine. An Electron window is the focused window while one of its views has the keyboard, or while the user picks from its menu bar, as on Electron. And a window goes fullscreen again when the app asks after the user left fullscreen with the desktop.
- cd538e4: An Electron app hears `web-contents-created` for each page it makes, and each page's `dom-ready`, so Slack shows its window.
- e7be3a1: electron-host's coverage checks hold every Electron event too: each one it never fires is filed in `events.json` with why.
- 7dc15f7: Electron apps start again on Domicile's engine. Slack died at start because the engine's Electron had no `app.requestSingleInstanceLock`; it has that now, and every other Electron API an app can call is there too. One the engine can't do yet hands the app to its own Electron with a notification saying so, instead of crashing it.
  
  An app whose wrapper script was just written no longer fails to open with "Text file busy" on Domicile's engine.
  
  Element and Claude run on the engine from their first start, since the engine now registers their own schemes before they ask.
- 70792da: Electron apps start on the engine more reliably:
  
  - Apps started at login wait up to a minute for the engine instead of failing at once.
  - An app whose package removed some of its unpacked files (nixpkgs' ChatGPT) starts.
  - safeStorage picks its backend the way Chromium does, from `--password-store` and the desktop, so Element no longer migrates its store and relaunches forever. `app.commandLine` now answers the switches the app was started with.
  - `session.allowNTLMCredentialsForDomains` is accepted, and Slack's `slack-webapp-dev` and ChatGPT's `codex-sandbox` schemes register from the engine's first start, so neither falls back on its first run.
- fa96f94: An Electron app hears its pages' state from the engine: their history, whether they're loading, which has the keyboard focus, their renderer's pid and whether it crashed. `webContents.navigationHistory` (and `canGoBack`, `goBack` and the rest) now walk the page's real history, `BrowserWindow.getFocusedWindow` and `isFocused` follow the page's focus, and `isLoading`, `isCrashed` and `getOSProcessId` answer truly, with Electron's `did-start-loading`, `did-stop-loading`, `focus`, `blur` and `render-process-gone` events.
- 3a2c786: An Electron app's Toggle Full Screen, Minimize, Reload and Force Reload menu items now work, so Claude Desktop's Full Screen does.
- 2e747a3: A test lists every Electron API an app can reach that electron-host does not have yet, and fails when that list changes.
- e03459a: ChatGPT opens again. It refuses to start on anything but OpenAI's own Electron fork, so `electron-host` hands it back to its own Electron before its main runs, with a notification saying so.
