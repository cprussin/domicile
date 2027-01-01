# @domicile-desktop/manganese-window-management

## 3.0.0

### Major Changes

- 9032149: Resting the pointer on a workspace chip opens its card: the workspace's name
  and its windows' titles, the rest summed up as "N more". Cards stay closed
  while the overview is open. `useWorkspaces()` has `titles` for it, filled from
  `titlesByWorkspace`; a shell that provides `WorkspacesContext` itself must
  fill it.
- 0317ce5: Pointer lock and confinement come with the SDK. `followPointerLock`,
  `lockFor` (`@domicile-desktop/sdk/pointer-lock`) and `confinementAsk`,
  `confinementBoxes` (`@domicile-desktop/sdk/pointer-confinement`) grant them to
  the window with the keyboard, whose client asked. `usePointerLock` and
  `usePointerConfinement` are in `@domicile-desktop/sdk-react/pointer-lock` and
  `@domicile-desktop/sdk-react/pointer-confinement`;
  `@domicile-desktop/manganese-window-management/usePointerLock` is gone. The
  simple shell locks and confines the pointer for games and VM viewers.
- cbfa4d1: Manganese's browser UI moves out of `@domicile-desktop/manganese-window-management` into the new `@domicile-desktop/manganese-browser`: the address bar, menus, find bar, zoom, site permissions and the hooks that read a `<webview>`'s page state. `manganese-window-management/browser/AppMenuBar` and `manganese-window-management/browser/browser-command` are `manganese-browser/AppMenuBar` and `manganese-browser/browser-command`.

### Minor Changes

- acf1f91: App windows stay on their workspaces, tiled and floated as they were, when the browser restarts or the shell reloads. They all went to workspace 1.
- a2b799c: The banner on a window you took from an agent has a Stop button that ends the agent's session, and no longer has Hide. It's roomier, and its buttons wrap under the text in a narrow window.
- 1fce39d: Manganese shows what agents are using: a violet ring and the agent's name around each window it uses, its own named pointer, a "You're using this window" banner with Give back on a window the user took, and the windows it uses in the agent pill with Take over. The component library adds the `agent` and `onAgent` colors.
- 3a3d179: `domicile send-shell set-tree <tree>` lays the desk out as a tree `get-tree`
  printed, and says which of its windows aren't open. `get-tree` gives each
  workspace's screen.
  
  `get-tree` and `get-workspaces` now name windows by the ids `list-windows`
  prints.
- 9511236: Move windows on springs: opening, closing, tab contents, restacking, the scratchpad, workspace switches and picture-in-picture. A workspace switch turned back midway reverses from where it is, a tab switch slides the revealed tab in from its side, and a moving tab's ring and shadow fade as a layer of their own.
- bf012f0: Right-clicking an extension's action in the tray opens the items the extension adds to its menu. `manganese-window-management` exports `AppMenuEntries` from `./browser/AppMenuBar`.
- 2a2328a: A shell command that acts on a window takes `--window <id>` after its first word (`domicile send-shell move --window <id> right`) and runs on that window, not the user's focus, and an agent's `send_shell` takes one for a window its seat holds, so an agent can move its own window to another workspace. A shell marks such commands `window: true` in `bindKeys`' `commands`, and `onCommand` gets the window as its second argument.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- 19fd61f: The window chrome's colors and shadows are tokens a theme can override: `shadows.focusGlow`, `colors.dropTint`, `colors.overviewTileHover`, `colors.agentPointerPaused`, `colors.tabHover`, `colors.tabLeaf`, `colors.tabWell` and `colors.tabEdgeNested`. The selection wash and the overview's dragged window use `accentTint`.
- 9032149: `TooltipGroup` opens the next tooltip in it at once while one is open, as
  Chrome's tab cards do. Manganese groups its tabs' and workspace chips' cards.
  A tab's card stays shut while the tab is dragged, and the `windows.tabPictures`
  shell option turns tab-card pictures off.
- d85cc61: The overview opens and closes on a spring and follows a four-finger pinch, turning back if the fingers do. Its tiles size by a scale transform, and card swaps and workspace rings slide on a spring. Add `useOverviewPinch` and a `progress` prop on `OverviewBackdrop`.
- f2f2a39: Hold Meta+M and talk to type into the focused window. Speech becomes text on this computer, with a model downloaded the first time. `dictation()` binds other keys, and `domicile-transcribe` gives any program speech to text.
- 173803e: Hide a part of a site from a browser window: **Hide this…** in the page's menu and **Hide…** in the pick card hide what was picked, everything like it or the section around it, with an Undo, and the shield shows them again. `PageMenuCommand.HideElement` is new; `PageElementPicker` takes `site` and `hideAt`, `PageMenuWindow` takes `hideAt`, `pageMenuFor`'s page takes `canHide`, and `AddressBar` and `SiteShield` take `onShowHidden`.
- 0ee2e8f: Pick parts of a browser window's page to copy: **Pick elements…** in the page's menu, Ctrl+Shift+C or `browser pick` outlines and numbers what you click, and copies it with a note as text or as a picture of the page. `BrowserCommand.Pick`, `PageMenuCommand.PickElements` and `PageElementPicker` are new.
- 0a271ee: `runManganese`'s `tab` and `tabRail` options choose the controls at a tab's end and on a tab rail; `NewTabButton`'s `run` runs a `domicile` command instead of opening the launcher.
- 20b26f3: Send a window flying into its workspace's chip in the bar, grow a client's dialog out of the window it is for, and land a dropped window on a spring. The window model remembers the window each client window is a dialog for (`opener`), and the workspace switcher marks each chip with `WORKSPACE_CHIP`.
- 3cc9d3d: Shader effects in manganese: workspace switches blur windows along their slide, the overview throws the wallpaper out of focus, glass dialogs such as the launcher are frosted, and the theme wipe comes in behind a soft edge. They are on by default, off under reduced motion, and switched with `shell_options.effects.windows`. Each effect takes `--device-pixel-ratio`, which the shell sets on `<html>`, so it measures in CSS pixels. Add `WINDOW_EFFECTS` and the `_slideBlur` and `_depthOfField` conditions.
- 06fcd97: Every command and MCP tool that acts on a window takes the window's id, and acts on the driver's focus without one: an agent's own focus for an agent. `close-window`, `kill-window`, `accessibility`, `accessibility-act` and `devtools` take it as `--window <id>`, and `close_window` takes `window`. Manganese runs any window command on a named window.
- c18b1a0: An agent seat's pointer and keyboard reach browser windows at desk positions. The compositor sends each step to the browser as `agent_input`, which hit tests the desk point to the page under it, refuses the shell's own page, carries drags between pages, and answers `agent_input_reached`. The user's own press or key in a browser window an agent holds takes it. Manganese draws an agent's ring, name and pointer on browser windows too, and its agent pill lists the browser windows an agent uses.
- 6f8fea2: Taking a window from an agent says so plainly. The window's ring turns amber and its tag reads "Paused", a banner slides down under its title bar with Give back and Hide, the agent's pointer turns gray there, and the agent pill turns amber. Rings fade in and out. Adds the `agentPaused` color token.
- d529513: The tab face reads six tokens from the window-management Panda preset: `radii.tabTop`, `radii.tabBottom`, `spacing.tabInset`, `spacing.tabGap`, `colors.tabOpen` and `colors.tabHiddenTitle`. Their defaults draw manganese's own tab.
- bf0f61a: The launcher's `!t` tag lists only the open browser pages that hold the other words, or all of them for none, and only a profile's with its tag. Ctrl+Shift+A in a browser window opens the launcher with it: `BrowserCommand.SearchPages`, which `Stage` reports through `onSearchPages`. The `launcher` command takes the text its box starts with, which `WindowState.launcherLine` holds and `Launcher` takes as `line`.
- 8c99222: Browser windows have a shield at the end of the address field. It shows how many ads and trackers were blocked on the page and turns protections off for this window only or always on the site, then reloads.
- 5a08372: `send-shell tour` shows a new person around: six things to try on their own
  desktop, each with the keys it is bound to and done once it happens.
- e3ccef6: The shield in the address bar has a switch for each protection beside ad blocking: Hide cookie banners, Remove tracking from links and Hide your device's details. Turning one off asks how long, this window only or always on the site, and reloads the page, as turning them all off does.
- d529513: Ctrl+L and Alt+D give a browser window's address field the keyboard with its
  text selected, as in Chrome; Escape there puts the address back and gives the
  keyboard to the page.
  
  - `BrowserCommand.FocusAddress` is the command; `BROWSER_KEYS` keeps both keys
    from extensions.
  - Breaking: `AddressBar` requires `onLeave`, and takes a `ref` to its field.
- 3c3374f: Your password manager's own keys, such as Ctrl+Shift+L for Bitwarden, fill the focused app's login too, in GTK, Qt and Electron apps. So does the new `fill-login` command. With one matching login it fills right away; otherwise a panel lets you pick it, or type it.
- d984e8c: The engine blocks a website page's popups in each profile whose new `protections.block_popups` is on, which it is unless set: a window opened without a click, one the lists' `$popup` rules name, an opener leaving for an ad the lists' `$popunder` rules name, and a hidden page leaving for another site right after it opened a window. A `<webview>` lists them with `blockedPopups()` and opens one after all with `openBlockedPopup(id)`, and a shield turns it on or off for a site or a window as `blockPopups`. Manganese shows "Popup blocked" beside the shield, with each one to open and "Always allow on this site", and Settings › Privacy has a switch for it.
- 014cd90: A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.
  
  - `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
  - `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.
- c62c1b2: Meta+Shift+T (`reopen`) brings back the window closed last, where it was: a browser window with its history and profile (`browser.restoreClosed`, `domicile.restoreClosedBrowserWindow`), an app's window by relaunching the app. Meta+T opens the launcher.
- 014cd90: A tab an extension moves into a window of its own splits out to a tab group beside the one it left, and the tabs it moves there next join it.
- 6c01657: `address-bar toggle|show|hide` shows or hides a browser window's address bar on
  the same page, and runs on a named window with `--window`. `addressBar(change)`
  builds it. A window whose bar is hidden shows a read-only address once its page
  leaves the origin the bar was hidden at, as an app window does. Hiding an app
  window's bar again restores the app's origin. A browser window's record has
  `barHiddenAt`, the address its bar was hidden at, and `appStart`, the address an
  app window opened at.
  `reopen` brings a browser window back with its bar shown or hidden as it was.
  `AppAddress` takes `isPrivate`, and hides a private window's site from agents.
- 68fe399: `domicile open --agent <session> <url>` opens a new browser window held by the agent's seat, listed with `agent` so the shell opens it without the user's focus; the engine's `open_url` answers with the window's id. Manganese opens a window an agent holds in a group of its own beside the user's. `domicile list-windows` gives browser windows `focused` and `size` from the engine's new `browser_windows` command.
- 1fce39d: `domicile exec --agent <session>` and `domicile open --agent <session>` start a program whose windows open held by the agent's seat, without an activation token. The MCP server's `exec` and `open` use them. Manganese opens a window an agent holds without taking the user's focus.
- 9032149: Resting the pointer on a hidden tab shows its window as it last drew itself,
  under its title. The card opens after 300 to 800 ms by the tab's width, as in
  Chrome. A page unloaded to free memory shows its title only.
- c224652: Meta+C labels the focused page's links and controls, the bars' and panels'
  controls, and the other windows, and typing a label presses it. Meta+Shift+C
  labels only the page's links and opens the one picked in a new window. The
  commands are `hints` and `hints window`.
- ebfa98f: A shell command an agent sends names the agent's seat (`onCommand(args, window, agent)`), and `ShellCommandHelp.agent` marks a command an agent runs on its own desk. In manganese, an agent's `workspace <name>` makes that workspace the agent's own: every window it opens opens there, and no screen changes.
- bfc6e43: A browser window's context menu draws extensions' items above Inspect. Manganese keeps its browser keys (`BROWSER_KEYS`), such as Ctrl+F and Ctrl+R, from extensions.
- aecbd9d: `domicile completions` asks the shell for placeholders only it knows: `bindKeys` takes `onComplete(args)`, which returns the words that can follow. Manganese completes its workspace names after `workspace` and `move container to workspace`.
- bf0f61a: The launcher lists open windows whose title, site or application's name holds the words typed, between the applications and the files, and Enter switches to one. `Launcher` takes `windows`, `Launch.Switched` names the window picked, `WindowAction.LauncherWindowPicked` goes to it even when an agent's seat holds it, `WindowState.recent` holds the windows by last use, and `applicationOf` and `windowIconOf` give a window's application and icon.

### Patch Changes

- bf58919: An app's menu that opens upward is drawn over the window's active tab, not under it.
- e1898b2: A link, an image or text dropped on the address bar replaces the address, ready for Enter, as in Chrome. It used to be inserted into the address of the page you were on.
- 1a0af82: A page's question about a USB, HID or serial device is a dialog over the page like the others: it takes the keyboard, Escape cancels it, and connecting takes its button. A permission question in a window with no address bar gets the keyboard as its window does, and Escape closes it.
- b24883a: Changing a window while it is dragged no longer breaks the desktop:
  
  - Floating or tiling a window while dragging or resizing it no longer replaces the desktop with an error.
  - Switching workspace while dragging a tiled window no longer leaves every window ignoring clicks.
  - Dropping on a tab group that collapsed, or a monitor unplugged, since the pointer last moved does nothing, rather than replacing the desktop with an error.
- de8a94d: A browser window gives up the keyboard while the desk is locked, so keys reach the lock screen rather than a focused page.
- 256113c: A see-through window that fills the screen no longer shows the bar, the tabs and the wallpaper behind it. It is over black, as its app expects.
- 19d6d95: A native app's popup takes the pointer only where it is, not over its whole window.
- 4befcbd: Dragging a group of one tab by its tab rail moves just the tab, as dragging the tab does, so dropping it in another group adds a tab rather than a group inside a tab.
- 2610f57: A video that goes fullscreen in an Electron app's `<webview>` fills the screen, not only its own box.
- c59fdb0: A dialog too big for the screen that can't shrink starts at the screen's edge,
  so less of it is out of sight.
- 69e12f9: The first window after you log in always has the keyboard. When the shell loaded slowly, no window got it.
- 51460e6: On an empty workspace, or once the last window is moved away or hidden, the window you left no longer gets what you type.
- fca1fa9: An edge dragged past a tiled window's smallest size waits there until the pointer comes back to it.
- c281842: A tall picture-in-picture video, such as one a phone recorded, opens inside its screen instead of over the bar.
- 7304b4c: An eleventh monitor stays dark, as there is no workspace for it. It took down the whole desktop.
- 492ef41: The launcher, clipboard and dialogs stay on the monitor they opened on and leave the others usable, and the screenshot picker covers every monitor. `PinnedDialog` keeps a `ModalDialog` on its screen, and `ModalDialog` takes `wide`.
- d3dcb84: A browser window an agent works in runs as shown on a hidden workspace, a screenshot of it is refused at once rather than timing out, the MCP server hints agents to work on a workspace the user isn't on, its batch results read a line a step, and manganese's workspace switcher dots workspaces an agent is working on.
- cf81dad: Closing a window fades it and shrinks it a little. A closing tab's contents close the same way, about the window's middle, instead of shrinking into the tab.
- 7ec6034: A floating window left alone as the last tiled one goes to the next monitor gets the keyboard.
- d095a02: An agent's screenshot blacks out a private window's tab icon along with its title.
- eb50db0: Agents see in each window tool's description to open their windows on a
  workspace of their own, and an unknown workspace says they are 1 to 10.
- d529513: Closing tabs one after another, a group's tab included, keeps the rest the same
  width until the pointer leaves the tab strip, as in Chrome.
- aaea8da: Meta+drag moves a window and Meta+right-drag resizes it even when the button is pressed together with Meta or just after it. A press made with Meta held, and its drag and release, now reach the shell's page over a `<webview>` instead of the page in it.
- 9c59e57: A workspace switch turned back, and every scratchpad stow, slide forwards on their spring from where the window is instead of playing the opposite slide backwards, which started in the spring's still tail. `turnedBack` in `springs` gives the offset.
- e6e624b: Easier to read and to press. A new `dangerFill` token colors `danger` buttons, the same red in both themes and dark enough for white text, and `warning` is a step darker in light mode. The default browser profile is a darker teal, `#0f766e`. A tab strip's buttons are 24px square instead of 20px.
- 28ee931: A workspace switched to just after login no longer jumps back to the first window's workspace.
- 08b4a9e: A site's permission question reaches past a window too small to show its answers.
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
- 04cf220: A tab switch's slide is clipped to the revealed tab's frame, so it no longer draws past its tab group's edge.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- ac9d357: A site's request for a permission, such as the camera, or to open an app takes no yes for its first half second, as the browser's other questions do.
- 5701ee7: `useNamedIcons` reads icons by name from a desktop's icon lookup. The tray's menu icons and the windows' icons use it.
- 8b4741d: Closing or sending away the last tiled window focuses the floating window in
  front, as in sway. Tabs an extension moves to a window of their own split out
  also while no window is focused.
- ccf321b: A held key acts once. A browser window's shortcuts don't repeat, apart from zoom: `runsOnPress` says which. A `ModalDialog` ignores the repeats of a held Enter or Space, which could answer it as it opened. An Electron app's auto-hidden menu bar stays hidden when Alt is let go after one of the desktop's shortcuts, or after Shift+Alt.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
- 50be65c: Right-clicking a browser tab opens a menu, as in Chrome: Reload, Duplicate, Close, Close other tabs, Close tabs to the right and Reopen closed tab. The right click no longer switches to the tab. `Stage` takes `onReopen`, `onTabDuplicate`, `onTabReload`, `onTabsClose`, `reloadAsk` and `reopens`.
- f59c3c5: A command an agent or a script runs on one window leaves a group you selected with `focus parent` selected, and the bar's agents panel says a window is in use rather than "Pointing", whatever the agent does in it.
- 37cbbde: Alt+Enter in the address field opens what Enter would in a new window, and puts the page's own address back. `Autocomplete` takes `onSuggestionHighlighted`.
- 57906ef: A command that names its window, such as an agent's, runs while the overview is open instead of doing nothing.
- 6a2a688: The launcher closes the clipboard history as it opens, and takes the labels to press off the screen.
- 6dd0c95: The SDK has `@domicile-desktop/sdk/sysfs` (`SysfsDesktop`, `sysfsEntries`, `sysfsLine`, `anyOf`) for reading `/sys`, and `@domicile-desktop/sdk/streams` (`eachOf`) for following a stream to its end. `system-audio`, `system-battery` and `system-bluetooth` no longer export their own `SysfsDesktop` from `./hardware`; take it from `@domicile-desktop/sdk/sysfs`.
- 8ae6059: A dialog bigger than the screen opens small enough to fit it, so its buttons
  are in reach.
- 53869ef: A video played fullscreen stays fullscreen when you go to another workspace and come back.
- d1859af: `addEventListener` types an `<app>`'s events with their `detail`, on the
  element and on `document`.
- 338bc2a: An agent that chose no workspace opens its windows on one the user isn't on,
  and `open` and `exec` take `show_to_user` to open beside the user's instead.
- aeb17b8: While locked, the desktop answers only its volume, brightness, keymap and night light keys.
- 8b27261: `domicile open --app <module>#<fragment>` opens an app module's window at that fragment, which the app reads as `location.hash`, and `domicile-settings <page>` opens Settings on that page. The shield's Privacy settings opens Settings on the Privacy page.
- 0b21ff1: Enter in the address bar gives the page the keyboard.
- 15783e2: A window that eases from or to a box a few pixels wide no longer freezes the desktop.
- ba6455f: A closing dialog puts the keyboard back in the window it was for, not in another float.
- 7650b86: Selecting the workspace you're on goes back to the one you were on last,
  however you left it: the pointer or `focus` moving to another screen counts.
- d81b449: Holding Meta over a float where it spills onto another screen no longer moves
  focus to that screen's window.
- e473cc9: Escape while dragging a tab or a tiled window cancels the drag: it drops
  nothing, and a tab moved along its strip goes back to its slot, as in Chrome.
- 86e10bf: A page's `alert()` hides the site's permission question until it is answered, instead of showing behind it.
- ba6455f: A window hidden in the scratchpad comes out when it asks for the keyboard, as from a notification.
- 93f6f78: A window that opens floating, reopened after it was tiled and closed, goes back
  beside the window it was next to.
- 6b4d5f7: A window that an agent's page opens is given its size, so the agent can click in it.
- 690f84c: A permission question from an extension gives the extension's name instead of its ID.
- 00abf2d: A page's dialogs, such as its `alert()`, reach past a window too small to show them whole.
- 0ba7b37: Accessibility fixes. A `Popover` is named by its `title`, its new `label` or its first `Panel`'s heading, and `PanelHeader` no longer takes `titleId`. `Drilldown` moves focus into the detail it opens and back out. Level meters are named, `TabRail`'s tabs and a notification's summary show keyboard focus, and Shift+Tab leaves the file picker's box. Title bars are groups named after their window, and the buttons on downloads and notifications say which one they act on.
- 6171dac: A floating window comes back in view when a swap in the overview puts its
  workspace on a smaller monitor.
- 2f71e94: A window a page opens at a size gives its page that size, as Chrome does, instead of taking the title and address bars out of it. A popup that would run off the screen is moved or shrunk to fit.
- f984684: A canceled window or tab drag drops nothing, and a tab moved along its strip
  goes back to its slot.
- ffbf766: A window whose page waits on an `alert()`, `confirm()` or `prompt()`, and an Electron app's window that asks for attention, marks its hidden tab with a bell and its workspace with an amber dot until the window has the keyboard.
- ce95142: A press in the overview moves no focus, so its keys work after a drag takes the pressed tile away.
- 3866564: A video that leaves fullscreen in a fullscreen tab group leaves the group fullscreen. `virtual-monitor add` is refused once every workspace has a monitor, instead of taking the desktop down. A bookmark whose site carries its icon in the page shows it.
- cefbf60: A finger drags windows, tabs, borders and floating videos, and a second finger leaves the drag alone.
- cb357cb: `domicile.pointer.warp(x, y, onlyOver, unlessOver)` moves the pointer only while it is over one of the `onlyOver` boxes and not over `unlessOver`; the engine checks. `onlyOver` is required. Manganese passes every other shown window's frame, so switching tabs or moving focus with the pointer over the top bar no longer warps it.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- bc48487: A window fullscreen by itself, such as a video, stays fullscreen when you move it to another workspace.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.
- 2b6671c: Two tab groups merged side by side keep a solid tab strip as their tabs slide
  together.
- a0767d2: A floating window whose workspace moves to a smaller monitor comes back into view when only a sliver of its title bar would show.
- 90dc651: The desktop forgets the layout of a monitor once it is unplugged. A dock that names its monitors anew at each plug left one behind every time.
- f885fd6: Locking, the volume and brightness keys and a layout switch work while the launcher is open, and a layout switch while the overview is.
- 00a880a: An Electron view's `webContents.focus()` no longer raises its window, so Claude
  Desktop stops taking the window back from a tab the user just picked.
- 272eb06: Alt pressed with Shift down no longer counts as Meta, which put the move-and-resize layer over the windows.
- d20d893: A video that leaves fullscreen goes back to its fullscreen group as the group is by then, after a window in it closed or it was split. Closing the video's window leaves the rest of the group fullscreen.
- 5b9aed8: What you type in a window as the shell reloads no longer goes to a page on another workspace. No window takes the keyboard until the compositor has listed them all.
- ec55770: The compositor reads the desk's applications for a shell: `domicile.apps.installed()` lists every desktop entry with the argv that starts it, `domicile.apps.openers(path)` names what opens a file with the argv each opens it with, the application `domicile open` runs first, and `domicile.apps.defaults(type)` names `mimeapps.list`'s defaults. They are the readers `domicile open` uses, so the launcher's "Open with" and what Enter opens agree by construction rather than by two parsers kept alike.
  
  `@domicile-desktop/system-apps` no longer parses desktop entries, `Exec` lines, `mimeapps.list` or shared MIME info: `desktop-entry`, `mime-apps` and `openers` are gone, `installedApps` takes only the desktop, and `findApps` searches the SDK's `InstalledApp`. A shell's `DialogDesktop` now needs `apps`. "Open with" now offers a text file of no known type the apps for text, as opening it does, and a `Terminal` application started from a notification on a desk with no terminal starts nothing rather than running with no terminal.
- 0b21ff1: Browser keys leave the page alone while its file picker or dialog is open.
- b4ffbb8: A page's question that replaces another starts unanswered, with nothing typed or picked for the one before.
- 4ce323b: A window that opens floating, such as a dialog, gets the size its app drew. It
  was two pixels narrower, which blurred its text.
- 43c4f4f: A floating window you reopen floats again when it closed on another workspace.
- f0fed78: A floating window takes the size its app draws. A dialog that grew or a video player that kept its film's shape was stretched over the old box.
- 7ec6034: `scratchpad show` hides the scratchpad after another window opens under it, and brings it from another workspace.
- f43cf4c: A finger on the lower half of a window's empty title bar drags the window. The touch went to the address bar under it, which took the drag as a scroll.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 0b21ff1: A page's dialog, question or failed load leaves the keyboard in the launcher or the address being typed.
- 7e029af: A monitor plugged in again, or back after it went dark, gets back the workspaces it had. A new monitor shows an empty workspace instead of a hidden one with windows.
- 7ec5e72: A shell starts faster and takes less memory: its build shares one copy of the packages' styling runtime, without the spacing scale's table. Closed popups and browser windows' address bars no longer render at each workspace switch.
- 330a48e: A browser window gives the keyboard back to the page or Electron view that had
  it, and a view's `webContents.focus()` asks for the keyboard in that view.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- 9e97085: A menu an agent opens in a window you can't see, such as a dropdown on another workspace, no longer shows on your screen. Shells mark such a page `<webview unseen>`, and the engine draws none of its popups.
- cefbf60: A floating video shows the right time as soon as the pointer is on it.
- 51460e6: An agent's right click in its window no longer switches your workspace or takes your keyboard. The menu it opens shows only in that window.
- fc634f0: In manganese, a page's question that allows something, such as opening an app
  or editing a file, starts with no button selected, so a key you were typing in
  the page doesn't answer it. Tab reaches its buttons, and Escape says no.
- 58c47d3: Draw a client that has a largest size at that size in the middle of a bigger tile, instead of stretching it over the tile.
- 27db304: The helpers only the package's tests and stories use are no longer published
  with it.
- b24883a: Closing a window that names a nested tab group while its workspace slides away, or giving room back to a group resized to a sliver, no longer replaces the desktop with an error.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- bcb8d8b: A link dragged from a private window onto a tab strip opens in a private
  window, and all that is drawn over a private page is marked
  `data-domicile-private`.
- 6ab65f6: Right-clicking the address field opens a menu to cut, copy, paste, paste and go, or select all. `ContextMenu` takes `finalFocus`, for what gets the keyboard as it closes.
- 11f0869: A site's permission question goes out of sight with its window and comes back with it, instead of refusing the site. A `persistent` `Popover` stays open as its `PopupScene` changes, and leaves an Escape pressed in something else to that.
- 621cef6: A window an agent opened on another workspace moves with that workspace as the overview opens, instead of sliding in from the middle of the screen.
- a9a7772: A page refused several downloads at once shows **Downloads blocked** in the address bar, which says why its download links do nothing and allows them again.
- a5f7b8c: `focus <direction>` wraps between windows side by side and never goes behind a
  fullscreen window, and `resize grow` widens a tab group rather than its hidden
  tabs. A float stays on its screen when a monitor is unplugged or shrinks, and
  stays a float when its app goes fullscreen on another monitor. Going back to
  the last workspace works after moving to one another monitor shows.
- ba6455f: `focus mode_toggle` goes between a fullscreen window and the floats over it, never to one behind it.
- f9a7123: Accessibility fixes. A page's date, time and month pickers give the keyboard back to the page when they close, keep it on "Next month" while turning months, and step hours and minutes with the arrow keys. The find bar says its match count, the lock screen says a wait once and that the desktop behind it is off limits, and a page's dialog no longer claims the whole desktop with `aria-modal`.
- a974e80: An Electron app's window no longer draws an address when its page goes to another site or is blank. Ctrl+R and Alt+Left no longer reload the app or take it back a page, which lost unsaved work: they do what the app's own menu says.
- ba6455f: A dialog, an app's small window or a scratchpad window opened over a fullscreen window shows over it.
- e53c8f2: Small controls (`size="sm"`) are 28px tall with 13px text, up from 24px and 12px, in the apps, panels, dialogs and the address bar. Window titles and tabs keep their height.
- f4ecbf6: A page opened right after another keeps the keyboard. The engine naming the previous, now hidden, window late left no window with it.
- 3d00b21: `domicile send-shell keymap <name>` fails for a name the config has no keymap by, and lists those it has. `useKeybindings` takes the names as `keymaps`.
- c375437: A notification shows over the overview, and takes clicks there. The overview's
  ring used to be drawn across it.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 418e8c4: A key typed right after a shortcut that moves the keyboard goes to the new window.
- 15cf669: A browser window shows `about:blank` in its address bar until the browser reports its page's address.
- e71a2f3: Locking the desktop ends a drag, such as a window's by its title bar. `usePressesEndAsItLocks` cancels every press held as it locks.
- 33ff97a: Screenshots and screen casts of a browser window on another workspace work. Manganese lays a captured window on a workspace no screen shows out under the wallpaper, as it lays a captured tab out under the tab in front of it, so its page keeps drawing. An agent's `devtools` `Page.captureScreenshot` lists its window as captured until it answers, in place of being refused for a window nobody draws, and the MCP server's `browser_screenshot` takes a window on another workspace.
- ba6455f: Going to a window behind a fullscreen one, from the launcher, the overview or its own request, ends the fullscreen.
- 7ef8b82: A floating window with no title bar has an edge and round corners at the top
  too. Its side edges used to stick up past its app's round corners.
- efb83c7: A screenshot that couldn't be saved, on a full disk say, tells you so in a notification, and leaves no empty file.
- 0c92ead: Windows stay put when a display joins above or to the left of the others, or leaves, as when an "Extend desktop" cast starts and ends. They used to slide across their own monitor. Picture-in-picture videos keep their place too, and the still pointer no longer takes the keyboard back.
- ce475e8: The clipboard history gives the shell a copied web address whole, up to 16,384 characters, so opening the one on the clipboard no longer cuts it at 480.
- 0207429: Draw a page's dialog once when its file picker is also open, instead of adding another on every render until the desktop froze.
- 76dd7fc: The keyboard's Play/Pause, Stop, Next and Previous keys control the media player that is playing, or else the last that played. A keybinding can do the same with `player("play-pause")`.
- 014cd90: A double click on an Electron app's message box answers that box alone. A box lists an `id`, which `browser.answerMessageBox` takes as its last argument.
- 4fc311d: Manganese lays out, under the wallpaper, the browser windows an agent opened
  or holds on a workspace nobody is looking at, while an agent is let in, so
  the agent's clicks at their pages' elements reach them.
- ee93a60: A site's sign-in form starts empty for each server.
- 7ef68c9: A window an agent holds no longer takes the user's keyboard when it asks for focus, such as a page the agent drives focusing a field.
- edb32f3: A right-button drag on a floating window's title bar does nothing, instead of throwing an error on every move.
- 10b9bc9: A site's "Sign in with" step takes no account for its first half second, as the site's other questions do.
- 851be50: An Electron app's hidden menu items keep their shortcuts, as in Electron: `appMenuShortcuts` from `@domicile-desktop/sdk/app-menu-shortcuts` reads them for `acceleratedBy`. `CmdOrCtrl+Plus` matches Ctrl+Shift+= on a US keyboard, and an accelerator such as `CmdOrCtrl+?` works and shows its keys.
- 0f3235c: A window opened by a page in an agent's window opens on the agent's workspace
  and leaves the user's focus alone.
- 64286c1: An Electron app's views stay over the notice for a page that crashed or failed to load, and keep the keyboard.
- 2538aed: Closing many windows at once no longer freezes the desktop, or moves the open windows in the document.
- cefbf60: A floating window resized to its smallest from the left or top stays put at fractional scales.
- 79e5d5f: After you use an Electron app's menu bar, what you type goes to the app again. Moving between the menus leaves the app's page alone.
- 0f3235c: - After a swap in the overview, an agent's next window and a reopened window
    go where their workspace's windows went.
  - A command on a named window keeps the previous workspace and the open tab
    over that window.
- 72d3e73: The focus glow and the selection tint share one `BoxOverlay` that follows their box of windows.
- 0f3235c: A browser window with no address bar (an app window, an extension's popup
  window or a fullscreen page) asks for its page's permission request over the
  page. Nothing drew it before, so the page waited forever.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- ba6455f: A float that closes or hides over a fullscreen window leaves the keyboard there, not in a float behind it.
- Updated dependencies [6a51ea9]
- Updated dependencies [e1898b2]
- Updated dependencies [1a0af82]
- Updated dependencies [b166eff]
- Updated dependencies [b204582]
- Updated dependencies [28da570]
- Updated dependencies [db4fe2a]
- Updated dependencies [e8f1f41]
- Updated dependencies [014cd90]
- Updated dependencies [5b1e64d]
- Updated dependencies [78df226]
- Updated dependencies [4809bee]
- Updated dependencies [3cc9d3d]
- Updated dependencies [2610f57]
- Updated dependencies [0e036c0]
- Updated dependencies [6980188]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [1fce39d]
- Updated dependencies [607d9cb]
- Updated dependencies [a2bf607]
- Updated dependencies [f934fff]
- Updated dependencies [7c34b72]
- Updated dependencies [8fa0909]
- Updated dependencies [79d8d48]
- Updated dependencies [786360e]
- Updated dependencies [1726356]
- Updated dependencies [014cd90]
- Updated dependencies [a600e5f]
- Updated dependencies [7612ace]
- Updated dependencies [0bd9078]
- Updated dependencies [c8c803b]
- Updated dependencies [492ef41]
- Updated dependencies [f6dd352]
- Updated dependencies [88a71a0]
- Updated dependencies [432551b]
- Updated dependencies [8530c04]
- Updated dependencies [2a2328a]
- Updated dependencies [dc1279f]
- Updated dependencies [b26f914]
- Updated dependencies [aaea8da]
- Updated dependencies [0e17f91]
- Updated dependencies [9c59e57]
- Updated dependencies [99a0851]
- Updated dependencies [0f3235c]
- Updated dependencies [9e97085]
- Updated dependencies [e6e624b]
- Updated dependencies [965e277]
- Updated dependencies [dcd750d]
- Updated dependencies [07fbb13]
- Updated dependencies [08b4a9e]
- Updated dependencies [8635664]
- Updated dependencies [962d6ae]
- Updated dependencies [fdf293c]
- Updated dependencies [2243710]
- Updated dependencies [b24d698]
- Updated dependencies [71aa7cc]
- Updated dependencies [ac9d357]
- Updated dependencies [ccf321b]
- Updated dependencies [59fc4d9]
- Updated dependencies [9032149]
- Updated dependencies [d529513]
- Updated dependencies [e33f628]
- Updated dependencies [2af23a9]
- Updated dependencies [014cd90]
- Updated dependencies [37cbbde]
- Updated dependencies [fb2d9c3]
- Updated dependencies [f10bcbf]
- Updated dependencies [211927f]
- Updated dependencies [c0ef8aa]
- Updated dependencies [6e014aa]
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
- Updated dependencies [173803e]
- Updated dependencies [8fa0909]
- Updated dependencies [16fbdc4]
- Updated dependencies [dfd68de]
- Updated dependencies [2285afe]
- Updated dependencies [0ee2e8f]
- Updated dependencies [0dce021]
- Updated dependencies [db55f37]
- Updated dependencies [e8f1f41]
- Updated dependencies [34f4903]
- Updated dependencies [196047d]
- Updated dependencies [b34ed91]
- Updated dependencies [50b429c]
- Updated dependencies [fc566f5]
- Updated dependencies [c8a08d4]
- Updated dependencies [690f84c]
- Updated dependencies [c0d8052]
- Updated dependencies [8b4741d]
- Updated dependencies [c8a08d4]
- Updated dependencies [bf4e447]
- Updated dependencies [a5ed5c5]
- Updated dependencies [00abf2d]
- Updated dependencies [7e55522]
- Updated dependencies [0ba7b37]
- Updated dependencies [64647b2]
- Updated dependencies [4eb4e75]
- Updated dependencies [d529513]
- Updated dependencies [2af23a9]
- Updated dependencies [239182f]
- Updated dependencies [f9a241c]
- Updated dependencies [2af23a9]
- Updated dependencies [90e1c93]
- Updated dependencies [6c0f9be]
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
- Updated dependencies [e2bd6aa]
- Updated dependencies [5b6f014]
- Updated dependencies [ebe0b28]
- Updated dependencies [eeec4a6]
- Updated dependencies [a2ee0c9]
- Updated dependencies [28da570]
- Updated dependencies [3866564]
- Updated dependencies [3838b39]
- Updated dependencies [80db3ab]
- Updated dependencies [86b0209]
- Updated dependencies [83d6c24]
- Updated dependencies [cb357cb]
- Updated dependencies [be80faf]
- Updated dependencies [0317ce5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [0b21ff1]
- Updated dependencies [4521f7e]
- Updated dependencies [20fe2b7]
- Updated dependencies [5125095]
- Updated dependencies [b24883a]
- Updated dependencies [2467684]
- Updated dependencies [e1bc029]
- Updated dependencies [b19827e]
- Updated dependencies [0f3235c]
- Updated dependencies [98c1d36]
- Updated dependencies [9045d2a]
- Updated dependencies [c7b527c]
- Updated dependencies [40a7dab]
- Updated dependencies [17eeea5]
- Updated dependencies [bf0f61a]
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
- Updated dependencies [d2812c8]
- Updated dependencies [c354742]
- Updated dependencies [35faa36]
- Updated dependencies [44f5935]
- Updated dependencies [014cd90]
- Updated dependencies [d529513]
- Updated dependencies [c7b527c]
- Updated dependencies [b9abd20]
- Updated dependencies [ec55770]
- Updated dependencies [014cd90]
- Updated dependencies [f1c138f]
- Updated dependencies [968f8a2]
- Updated dependencies [b4ffbb8]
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
- Updated dependencies [cbfa4d1]
- Updated dependencies [7ec5e72]
- Updated dependencies [330a48e]
- Updated dependencies [9e7b2b6]
- Updated dependencies [014cd90]
- Updated dependencies [7c1bae7]
- Updated dependencies [9e97085]
- Updated dependencies [91fdd54]
- Updated dependencies [51460e6]
- Updated dependencies [5bac2d8]
- Updated dependencies [84892d7]
- Updated dependencies [2759ed8]
- Updated dependencies [bb1ebae]
- Updated dependencies [fc634f0]
- Updated dependencies [d67a626]
- Updated dependencies [97ce0aa]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [e1b32d7]
- Updated dependencies [c281842]
- Updated dependencies [27db304]
- Updated dependencies [2c9d3e7]
- Updated dependencies [dfd68de]
- Updated dependencies [02e8509]
- Updated dependencies [2ac436e]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [6ab65f6]
- Updated dependencies [9d95c3f]
- Updated dependencies [47c56ec]
- Updated dependencies [11f0869]
- Updated dependencies [8231489]
- Updated dependencies [a9a7772]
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
- Updated dependencies [f9a7123]
- Updated dependencies [aef2cec]
- Updated dependencies [c88f0c2]
- Updated dependencies [c62c1b2]
- Updated dependencies [2af23a9]
- Updated dependencies [894d8e4]
- Updated dependencies [a974e80]
- Updated dependencies [8de878a]
- Updated dependencies [e53c8f2]
- Updated dependencies [ba0f80b]
- Updated dependencies [014cd90]
- Updated dependencies [dd18fa8]
- Updated dependencies [0f3235c]
- Updated dependencies [5aa6c72]
- Updated dependencies [93b10e5]
- Updated dependencies [089b085]
- Updated dependencies [b977b8a]
- Updated dependencies [9b98109]
- Updated dependencies [90e1c93]
- Updated dependencies [87eba5d]
- Updated dependencies [dd3db2f]
- Updated dependencies [76a52f9]
- Updated dependencies [9f91f19]
- Updated dependencies [ada1d03]
- Updated dependencies [dd97531]
- Updated dependencies [6c01657]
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
- Updated dependencies [c6f842b]
- Updated dependencies [93a6ece]
- Updated dependencies [3e5e3ff]
- Updated dependencies [d844b7e]
- Updated dependencies [0d2c667]
- Updated dependencies [9032149]
- Updated dependencies [3cc9d3d]
- Updated dependencies [d4ec277]
- Updated dependencies [0f3235c]
- Updated dependencies [be671b8]
- Updated dependencies [33bb81c]
- Updated dependencies [68fe399]
- Updated dependencies [0966517]
- Updated dependencies [78df226]
- Updated dependencies [10b9bc9]
- Updated dependencies [96b06ae]
- Updated dependencies [851be50]
- Updated dependencies [ccabdf6]
- Updated dependencies [2af23a9]
- Updated dependencies [5360822]
- Updated dependencies [cc64389]
- Updated dependencies [ebfa98f]
- Updated dependencies [6925f52]
- Updated dependencies [55d3d53]
- Updated dependencies [cd7e775]
- Updated dependencies [cf5415d]
- Updated dependencies [78df226]
- Updated dependencies [014cd90]
- Updated dependencies [dd380a0]
- Updated dependencies [a584760]
- Updated dependencies [f934fff]
- Updated dependencies [d17c605]
- Updated dependencies [aecbd9d]
- Updated dependencies [3d00b21]
- Updated dependencies [2a6155e]
- Updated dependencies [18f4439]
- Updated dependencies [cc0a855]
- Updated dependencies [4c5811c]
- Updated dependencies [d529513]
- Updated dependencies [8b4741d]
- Updated dependencies [836230d]
- Updated dependencies [77ad5ec]
- Updated dependencies [a64fb76]
  - @domicile-desktop/sdk-component-library@3.0.0
  - @domicile-desktop/manganese-address@1.1.1
  - @domicile-desktop/manganese-browser@1.0.0
  - @domicile-desktop/manganese-page-requests@1.3.1
  - @domicile-desktop/sdk@4.0.0
  - @domicile-desktop/sdk-react@1.0.0
  - @domicile-desktop/system-apps@2.0.0
  - @domicile-desktop/manganese-bar@1.2.0
  - @domicile-desktop/manganese-portal-dialog@1.0.0

## 2.0.0

### Major Changes

- a2cab16: `domicile exec <program> [<arg>...]` and the SDK's `KeyAction.Exec` start a program for any shell, found on the desktop's `PATH`, and say why when it does not start; a key's failed start is a notification. Manganese's `exec` command is gone: its `exec()` builds `KeyAction.Exec`. `domicile drag` replaces `pointer press`/`release`, which let go as each command ended, and `domicile type` presses Return for a line break. The MCP server gains an `exec` tool, and its `drag` holds the button.

### Minor Changes

- 394ecc7: Electron apps can pop up menus (`Menu.popup`), as Claude's menu button does: the shell draws the app's menu where the button was pressed, with the same look as the app's menu bar, and the entry chosen runs in the app. Shells read a window's popup menu from `popupMenu` (`appPopupMenu` in `@domicile-desktop/sdk/app-menu`) and answer it with `domicile.browser.answerPopupMenu`.
- 8f74f44: Manganese shows an Electron app's message box over the window that asked, with the app's buttons in its order. Enter presses the app's default button and Escape its cancel button, and the app's checkbox, such as "Don't ask again", is a switch. `@domicile-desktop/sdk/message-box` reads a window's `messageBox` for any shell.
- d3978bb: Electron apps' views show in their windows. The SDK lists them in `domicile.browser.views`, apart from `domicile.browser.windows`, so window lists, task switchers and tiling never treat a view as a window. Manganese draws each view over its window's page where its app asks, hides it while the app hides it, treats a click in it as a click in the window, and runs the app's menu keys pressed in it.
- 2794947: Electron apps can make their windows fullscreen (`setFullScreen`), and they read and hear what the shell makes them (`isMaximized`, `isFullScreen`, `maximize`, `enter-full-screen` and the rest) instead of a window that always reads as normal. Shells read what an app asks from a window's `wantsMaximized`, `wantsMinimized` and `wantsFullscreen`, and report what they made it with `domicile.browser.setWindowState`.
- 0e71fa1: Games and VM viewers can confine the pointer to their window, or the part of it they name, and read raw mouse motion. On a console the engine holds its cursor inside the boxes the shell passes to the new `DomicileHost.confinePointer` (`pointer.confine` in the SDK), across monitors too; `DomicileWindow.pointerRegion` is the client's region. Relative motion now carries the mouse's unaccelerated deltas from libinput as `dx_unaccel`/`dy_unaccel`, so aiming no longer follows pointer acceleration, and a shell's warp still sends no motion. Manganese confines the pointer for the focused window that asks, and follows it as it moves.
- 94f365b: `layout tabbed` and `layout stacking` on a group already in that layout act on the split around it, so Meta+W merges groups side by side into one tabbed group.
- cd75f9a: Picture-in-picture video works: a video's picture-in-picture button, or a site's, floats the video over your windows in the corner of its screen. Drag it to move it, drag an edge to resize it, and point at it for play, pause, track, back-to-tab and close controls. Shells list the videos in `domicile.pictureInPicture` and show one with `<app picture-in-picture="id">`.
- 09a3ad4: The profile menu switches the page's profile's extensions on and off. Every profile now has every extension the config names, switched on or off in it, so one switched off keeps its data. A profile whose config names its `extensions` has those switches locked to the config; any other starts each extension on (off in a private profile) and leaves it to the user. Shells get `browser.setExtensionEnabled(profile, id, enabled)` and each profile's `extensions`, `enabledExtensions` and `lockedExtensions`.
- 24b88fb: Dragging the title bar or edge an app draws itself, such as a GNOME app's header bar or Firefox's tab strip, moves or resizes its window. The compositor checks the press is still held, takes it from the app, and reports `WindowRequest.Move` or `WindowRequest.Resize` (with a `ResizeEdge`); Manganese runs the drag as it does a Meta drag.
- b0fad3c: A four-finger swipe up opens the overview, and down closes it. Down still pulls the scratchpad down, and up puts it away while it is out. The new `layer up` and `layer down` commands do this for any binding.
- d566f68: A cursor an app draws itself, such as a game's, an image editor's brush or a VM viewer's, now shows in place of the arrow. The compositor sends each image the app commits as a PNG on `app_cursor`, and `DomicileWindow.cursorImage` gives it to the shell as a CSS `cursor` value. Manganese sets it on the window's element.
- 5c11ddc: `domicile list-bindings` prints the running shell's keys and gestures in each
  binding mode and what they run. A shell command can now answer, and
  `domicile send-shell` prints the answer: Manganese's `get-workspaces` and
  `get-tree` answer with JSON, as `swaymsg -t get_workspaces` and `get_tree` do.
  
  Breaking: `onCommand` may return `Ok({ output })`;
  `shell.commands(help, bindings)` takes the bindings, which `bindKeys`
  describes for you; and `shell.answer(sent, ran)` takes the command's `Result`.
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
- bc8db8f: Remove a copy from the clipboard history: `clipboard.remove(id)` in the SDK, and a Remove button and the Delete key in manganese's clipboard panel. Each entry says whether it is `current`; removing the current one empties the clipboard.
- 9c805c4: Back and Forward list the pages that way on a long press or right click, as in Chrome. `<webview>` gains `history()`, `goToHistoryEntry()` and `goToHistoryEntryInNewWindow()` for shells' own menus.
- 9bd54ab: The config can name a terminal with `terminal`, such as `["kitty"]`. When it does, applications that run in a terminal, such as htop and vim, show up in the launcher and under "Open with", and `domicile open` runs them in it. Meta+Return opens it in Manganese. Without one, nothing changes: Domicile still has no default terminal.
- 09be8b7: Text fields in pages, web apps and Electron apps check spelling, in American English unless the config's `spellcheck.languages` says otherwise. The dictionaries ship with the engine and are never downloaded. A context menu event over a misspelled word carries `misspelledWord`, `spellingSuggestions` and `replaceMisspelling()`, and runs `add-to-dictionary`; manganese puts the suggestions at the top of the field's menu.
- da632d6: A shell can give you a way back from a VM or remote desktop viewer that holds your shortcuts. A chord bound `--inhibited Meta+Escape` stays the shell's while that window has the keyboard, and `keyboard.switchShortcutsInhibitor` turns the window's hold off and on. Manganese has a `shortcuts-inhibitor toggle` command to bind to it.
- e4f3394: Right-click a video for "Picture in picture", and drag a picture-in-picture video's progress bar to move through it. Shells get the menu's `picture-in-picture` action with `canPictureInPicture` / `inPictureInPicture`, and `pictureInPicture.seek(id, seconds)`.
- e7b707c: The profile menu pins a site to a browser profile, so it opens there from now on. The engine keeps the pins across restarts, under the config's own `browser.sites`: a site the config names shows locked. Shells get `browser.pin(site, profile)`, `browser.siteFor(url)` and each profile's `pinnedSites` and `configSites`.
- 756c1bd: `domicile list-shell-commands` (also `send-shell --help`) prints the commands
  `send-shell` takes, as the running shell describes them. `send-shell` now fails
  with the shell's reason when the shell refuses a command or never says it ran
  it, instead of always succeeding.
  
  Breaking: `bindKeys` takes `commands`, describing what `onCommand` runs, and
  `onCommand` returns `Ok("ran")` or `Err(reason)`. `shell.commands(help)`
  replaces listening without a description, and `shell.answer(sent, refused)`
  reports how each command ended. Manganese describes all of its commands.
- 133ce8a: Browser profiles have an order. The config's `browser.order` lists profile ids, and the profiles it leaves out follow by id. The compositor sends the profiles in that order, so the profile menu and Settings list them that way.
  
  Settings' Profiles page moves a profile up or down. After its swatches, a color well takes any color, and the swatches now include the theme's cyan.
  
  In the profile menu, middle-clicking a profile opens the page in a new window of that profile, using `ListRow`'s new `onMiddlePress`. The profile button writes its name in black on light colors, where white would be hard to read.
- e458dd7: The address bar starts with the page's browser profile, in its color. Its menu moves the page to another profile in place or opens it in a new window of one. Tabs of pages outside the default profile carry a dot of its color on their icon.
- 6e41263: An Electron app's window that asks for attention draws its edge in the warning color, one that ignores the mouse lets the pointer through to what is under it, and one with a shape draws its page and takes clicks only within it.
- 19cc2c5: Tapping Super on its own opens and closes the overview, as it does on GNOME and KDE. Holding Super for a shortcut, a drag or a scroll still works as before. Shells can bind a tap of any modifier alone by writing just its name, such as `Meta` or `Alt`, in their keybindings.
- a5ade39: Games and VM viewers can lock the pointer (`zwp_pointer_constraints_v1`). The compositor offers the lock to the shell for the window under the pointer as `pointerConstraint`, and tells the client only once the shell holds a pointer lock on the window's `<app>` and reports it with `windows.pointerConstrained()`. The engine grants a shell's pointer lock with no click first and no browser bubble. Manganese locks for the focused window and lets go when the keyboard moves away. Confining the pointer to a window is offered but not taken yet.
- 5315b06: A video entering picture-in-picture grows out of its place in the page, and "Back to tab" shrinks it back in. Shells read where it was from the video's `source`.
- 0c5f1ce: Text, a link or an image dragged onto a group's tabs opens in a new tab there, where the blue bar shows.

### Patch Changes

- 0ee4ce8: The cursor changes over links and text in Firefox and Tor Browser. Both shells show the cursor a client asks for over its popups and bubbles.
- d194a0d: A Ctrl+click opens in a new window wherever a middle click does: Back, Forward, the pages in their menus, and the profiles in the profile menu.
  
  - `@domicile-desktop/component-library/new-tab-click`: `newTabClick(onOpen, onOpenInNew)` gives `onClick` and `onAuxClick` handlers that call `onOpenInNew` for a middle click or a Ctrl+click, as a link opens in a new tab.
  - `ListRow`'s `onMiddlePress` is `onPressInNew`, and takes a Ctrl+click too.
- 3aaca85: Title bars and tabs fade between their colors with opacity alone, so the compositor eases them without repainting the bar on every frame. They look the same as before.
- 64bda78: Hiding a background app's window, such as Messages, plays the same closing animation as closing any other window.
- 0492adf: Switching workspaces keeps a floating window that hangs off the screen on its own workspace, instead of sliding its off-screen part into view.
- 5ef4689: Typing in a window ends a group selection (Meta+A) around it. `<app>` and `<webview>` fire `domicile-key-delivered`, which names no key, for each key press their window gets.
- a77b1e0: An Electron app's views ask for files as its window's page does, so uploads and downloads from a page the app put in a view, as Claude's is, open the file picker instead of doing nothing.
- 3e37020: A client asking to be minimized now reaches the shell as `WindowRequest.Minimize`. The shell can also set `WindowState.Resizing` on a window while it resizes it, and the client sees `resizing` in its configure.
- 5090cbd: The drop target and the selection tint draw over Firefox and Tor Browser windows.
- 5a70826: A video entering picture-in-picture grows out of its page again, the close button shrinks it back too, and neither way flashes. `<app picture-in-picture>` fires `PICTURE_IN_PICTURE_SHOWN_EVENT` once it draws the video.
- 57f6fe2: Floating windows no longer vanish behind tiled windows for a moment as the overview closes.
- 5b3650f: Popups close when the desk changes under them. `PopupScene` closes every popup inside it when its `scene` key changes, and `PopupBoundary` closes its popups when its box moves. Manganese keys the scene on the overview, launcher, clipboard, each screen's workspace, fullscreen and scratchpad windows.
- 4b7a878: The overview opens and closes more smoothly: the engine no longer waits for hidden workspaces' windows to draw, and opening or closing no longer restyles every part of every window.
- 1cbbfb5: `Button` takes `label` on a text button as a longer name, such as "Forget Codex", and still draws it as text. Only an element child makes an icon-only button. Settings' Agents page draws Sign out, Forget and Stop with their padding again.
- 5a896a8: Print takes a screenshot while the launcher is open. A shell screenshot asked for while the shell's screenshot dialog is up answers as that dialog does, instead of showing a second dialog once it closes.
- 637cc16: Pages take the mouse right after a window is resized by its edge. A fast resize released over a browser window no longer leaves the resize cursor over its page or sends the next clicks to the desktop.
- 6a0772b: A tab dragged out of a nested group drops before or after the group's own tab, including past it when the group is the last tab.
- d1b3ab9: A picture-in-picture video floats in its own shape instead of stretched into a square, and its back-to-tab and close buttons work.
- eaa92c7: Showing a background app's window, such as Messages, plays the opening animation.
- 537a8d8: A group selected with Meta+A now gives focus back to its window when you click in that window, or when the pointer leaves for another monitor and comes back.
- e3d8320: A nested tab group's only window drags out past the group's own tab, so it leaves a group that is the first or last tab of its strip.
- 876c824: The overview's workspace rings slide with `translate` as workspaces swap, on the compositor with the cards they ring.
- 18c887f: Number new screens' workspaces in reading order (rows top to bottom, then left to right) instead of the host's display order, so a docked laptop left of its monitors starts on workspace 1.
- 3600d3b: Loading skeletons in History and the splash's dot grid move with transforms, and shadows that fade in fade on their own layer, so they no longer repaint every frame. A check fails on new animations of properties the compositor cannot run.
- 0a23f7c: The open tab's outline is unbroken around its close button: the buttons' fill stays inside the tab's edge, with no seam round the buttons at a fractional scale.
- 9ea68bf: A window dropped on the side of a nested group's window splits beside the group, as the overlay shows, instead of joining the outer strip.
- 60e5932: The address bar's browser profile button acts like the other buttons. It shows the pointer cursor, darkens on hover and when pressed, and fades between the two.
- 1209f22: Firefox and Tor Browser windows slide, open, close and ease with the rest of the desktop. A client's popups are drawn with its window and play its motion.
- bab0ed1: At `domicile set-log-level debug shell`, each window action logs as `[windows]` with the windows, screens and workspaces it names, then what it changed: focus, the shown workspaces, the overview, the launcher, the scratchpad.
- 52a2a9c: Opening, closing and settling a browser window no longer rasters its page again every frame, which made these animations janky on heavy pages. A fading window also reuses its page's last drawing instead of redrawing it each frame.
- b5edfcd: A tab opening or closing keeps an edge and shadow while it moves, so it shows over a tab that looks like it.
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
- Updated dependencies [f268f2d]
- Updated dependencies [5fe0d76]
- Updated dependencies [6e41263]
- Updated dependencies [dec9fc2]
- Updated dependencies [6aad1fa]
  - @domicile-desktop/component-library@2.2.0
  - @domicile-desktop/manganese-page-requests@1.3.0
  - @domicile-desktop/sdk@3.0.0
  - @domicile-desktop/system-apps@1.3.0
  - @domicile-desktop/manganese-address@1.1.0
  - @domicile-desktop/manganese-bar@1.1.3
  - @domicile-desktop/manganese-host@2.0.3

## 1.3.0

### Minor Changes

- 28e836c: Tab groups nest. A selected group moved with Meta+Shift+arrow goes into the next group as a tab, along its tabs, then out past the last one. The new `group` command (Meta+G) turns the focused tab into a group of its own in the same slot.
- 6930e8f: Manganese's touchpad gestures: a three-finger swipe moves focus that way, as Meta+H/J/K/L do. Four fingers now switch workspaces (left and right), and pull the scratchpad down or push it back up (down and up). Shells can bind the scratchpad's two directions with the new `scratchpad bring` and `scratchpad hide` commands.
- c664ef4: Shells bind touchscreen swipes in from a screen's edge, written `edge:left`, `edge:right`, `edge:top`, `edge:bottom` or `edge`, beside their keys and touchpad gestures. A finger landing at an edge the shell binds waits until it is clearly coming in; a scroll or tap there still reaches the app underneath. Manganese swipes between a monitor's workspaces from its side edges.
- 7371c33: In the overview, Meta+H/J/K/L moves between workspaces and Meta+Shift+H/J/K/L swaps the picked one with its neighbor, windows and all. The arrow keys move the way they point. Other window and workspace keys do nothing while it is open.
- 1af639c: File access, client certificate, Bluetooth pairing and extension permission prompts now ask in the shell, over the page, instead of in Chrome's unstyled dialogs drawn over the desktop. Sites in browser windows can now be allowed to edit files they open. `<webview>` fires `domicile-prompt`.
- 62ccd23: Manganese has an overview: each monitor's workspaces at once, with their live windows. Open it with Meta+O, a four-finger pinch in, or the new button before the workspaces in the bar. Click a workspace or a window to go there, or drag a window onto another workspace to move it. A four-finger pinch out opens the launcher, whose button now shows a sparkle that twinkles when pointed at. The component library adds `AnimatedSparkleIcon`.
- bb1e4cb: A page's tooltips, the "send the form again?" question on reload and the "page isn't responding" question are now the shell's, instead of Chrome's. `<webview>` reports its tooltip as `tooltip` with `domicile-tooltip-change`, and `domicile-prompt` gains the `resend-form` and `unresponsive` kinds. Reloading a page a form posted to used to do nothing; it now asks.
- f592184: Shells bind touchpad gestures of three fingers or more beside their keys, in sway's `bindgesture` grammar such as `swipe:3:left`, and in the same modes. `DomicileHost.grabGesture()` and the `gesture` event carry every phase; `domicile.gestures` wraps them. Manganese swipes four fingers between a monitor's workspaces, and gains `workspace next_on_output` and `prev_on_output`.
- 18413ff: A link for an app, such as Zoom or Slack, asks "Open Zoom?" over its page in the shell's style, naming the app and showing its icon, instead of Chrome's unstyled "Open xdg-open?" dialog. A secure site can be let open these links without asking. Shells get `domicile-external-app` on `<webview>`.
- 69fe0d8: A page that can't load, has a certificate problem, is flagged as unsafe or crashes now shows a shell page with Try again, Go back or Continue anyway, instead of Chrome's own error and warning pages. `<webview>` reports why as `pageFailure` with `domicile-page-failure-change`, and `proceedPastWarning()` passes a warning.
- 92a4035: Spreading four fingers closes the overview, and pinching in inside it no longer does: `pinch:4:inward` is `overview show` and `pinch:4:outward` is `overview hide`, both new commands. The launcher moves to a three-finger spread (`pinch:3:outward`).
- a354497: A site or proxy that asks for a username and password now asks in the shell, over the page, instead of in Chrome's unstyled dialog drawn over the desktop. `<webview>` fires `domicile-sign-in`.
- 9246b97: A page's color, date and time pickers and a text box's suggestion list are now drawn by the shell, hung from the control, instead of by Chrome. `<webview>` fires `domicile-picker` with the control's kind, value, suggestions and box, answered with `choose()` or `cancel()`.

### Patch Changes

- 76c4390: Swapping workspaces in the overview slides each workspace's whole tile with its windows, not just the windows.
- cd7e4ba: Hovering a tab group's rail focuses the group's open window.
- b3e7457: Drag a nested group's tab along its strip or out of it, and move other tabs past it. The tab strip above a nested group no longer turns into a resize handle.
- 55194ce: Switching tabs again before the last switch has faded no longer flashes a tab you left earlier, or the desktop, for a frame or two.
- 8375015: Closing a tab in a group now shrinks and fades its contents out, as closing a window does, instead of only crossfading them into the next tab.
- f6dc5b2: Resizing a window by its edge always ends when the mouse button is let go, so the resize cursor no longer sticks and windows take clicks again.
- e2a04a5: Workspace switches and scratchpad slides no longer stall at the start while a heavy page on the incoming workspace draws again.
- 174918e: In the overview, Meta+H/J/K/L now shows which workspace it moved to with a white ring and moves on to the next monitor at the edge, and keys other than the overview's own (and lock, screenshot, volume and brightness) do nothing, so Meta+Enter no longer opens a terminal behind it.
- e2418db: In the overview, the ring round the picked workspace slides with it as it swaps, and Meta+Shift+H/J/K/L swaps with a workspace on the next monitor at the edge. The ring under the pointer is fainter than the picked workspace's, so the two are easy to tell apart.
- 1df09a6: Honor a native client's requested fullscreen display and keep its window on that display when leaving fullscreen.
- 280ce42: A window moving to another tab group slides over the tab strips on its way, not under them.
- f4f993a: A closing window stays under the floating windows over it, instead of flashing above them.
- 87ad25a: Opening and closing a tab in a group is easier to see. A new tab's contents grow out of its tab in the strip and fade in, and a closing tab's shrink back into it, over twice as long as before. Before, a new tab only crossfaded over the tab it hid, and a closing tab barely shrank.
- 56adc6f: The overview opens like a camera pulling back from the workspace you're on: every workspace moves together, the others coming in from the side they sit on, and the names settle in as it lands. Closing pushes back into the workspace you picked.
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
  - @domicile-desktop/manganese-page-requests@1.2.0
  - @domicile-desktop/system-apps@1.2.0
  - @domicile-desktop/manganese-bar@1.1.2
  - @domicile-desktop/manganese-address@1.0.3
  - @domicile-desktop/manganese-host@2.0.2

## 1.2.0

### Minor Changes

- fdad979: Middle-clicking Back or Forward in a browser window's address bar opens that step in a new window, as Chrome does in a new tab. The new window keeps the page's history, and the window you clicked in stays where it was.
  
  `<webview>` gains `goBackInNewWindow()` and `goForwardInNewWindow()`.

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/component-library@2.0.1
  - @domicile-desktop/manganese-address@1.0.2
  - @domicile-desktop/manganese-host@2.0.1
  - @domicile-desktop/manganese-page-requests@1.1.1
  - @domicile-desktop/system-apps@1.1.1
  - @domicile-desktop/manganese-bar@1.1.1

## 1.1.0

### Minor Changes

- aa215a9: Every tiled window is in a tab group, so a new window always opens as a tab. Splitting is a move: Meta+B / Meta+V move the window out of its group to the right / below, Meta+E splits a group's tabs into groups side by side, and Meta+W on a selected split merges its groups. Meta+Shift+arrow moves a window alone in its group into the next group as a tab.
- 66d220b: Show a browser window's zoom and finished downloads in popups that hang from the address bar, as Chrome does. The downloads popup lists each file with Open, Show in folder and Remove from list, and the Downloaded indicator opens it again. `<webview>` gains `downloadCompletedPaths` and `removeCompletedDownload()`; `Popover` gains `anchor` and `quiet`; `ListRow` gains `endOnHover`.
- 9fe15f8: Downloads from every window, browser and app alike, now show in one Downloads item on the bar, shown while there are any. It says how far the downloads in progress have come, and its panel lists each download with where it came from, to cancel, open, show in its folder, or remove. The address bar's downloads chip and the downloads popup over the page are gone.
  
  The engine keeps one list of the desk's downloads, so a download outlives its window. The SDK reads it as `domicile.downloads` (`list`, `cancel`, `remove`, `clear`, and a `change` event); `<webview>`'s per-page download properties, `clearCompletedDownloads`, `removeCompletedDownload` and `downloadschange` are removed.
- e60eb1f: Dropping a window or tab on the middle of another window puts it in that window's tab group, after it, instead of swapping the two. Dropping on any edge of a window in a tab group of one puts the window beside it, rather than into its strip for some edges.
- 2d2289b: Leave closed inboxes' windows out of the screenshot, share and record pickers. `PortalDialogs` takes `closedBrowsers`, the browser windows a shell keeps running but shows as closed; `closedBrowsersOf` lists a manganese desktop's.
- a113605: Inboxes open as app windows instead of a page in the notifications drawer. Messages is one window that keeps running in the background: closing it hides it. Each Gmail account has one window, reused by its inbox row, its bar counter and its new-mail notifications. `Inbox.Page` is replaced by `Inbox.Window`, and an inbox's `launcherName` adds a launcher entry that opens its window.
- 44d0983: Switch keyboard layouts at runtime. `input.keyboard.keymaps` lists named keymaps; the first is the one the desktop starts on. The `keymap next` and `keymap <name>` commands switch every keyboard and show a toast, and the new `Keymap` bar item, in the default bar left of the theme toggle and on the lock screen, shows and switches it. The item's list and the toast show xkb's name for each layout. A switch lasts until the desktop restarts. The shell option `keymap.hideDefault` hides the item on the first keymap, and the Settings app's Keyboard page edits the list.
  
  The component library adds `ChoiceRow` (`RadioRow`, `CheckboxRow` and `ChoiceList`), the screenshot picker's rows as a component, and `ChoiceToast` takes a `detail` line.
- d210cae: A browser window's right-click menu offers Zoom in, Zoom out and, once zoomed, Reset zoom over the page, and names the Back, Forward and Reload chords.
- c15ba93: Shells and manganese packages take the typed `Domicile` instead of the raw host. `PortalDialogs` takes `domicile` (no more `host`/`desktopOf`), `usePortalWallpaper` and manganese-host's helpers take `Domicile` slices, and the SDK's `bindKeys`, `fireGlobalShortcuts`, `watchShellOptions` and `casting` take namespaces. Adds `portals.fireShortcut`.
- f8b1742: New manganese command, for a key or `domicile send-shell`: `night-light` toggles the night light, as the brightness popover's switch does.
- e97b6b2: New manganese commands, for a key or `domicile send-shell`: `virtual-monitor add [<width>x<height>]` adds a monitor with no connector, and `virtual-monitor remove` removes the newest one added.
- 0abccd9: New manganese commands, for a key or `domicile send-shell`: `notifications` toggles the notification drawer, `notifications clear` clears it, and `idle-inhibitor` toggles keeping the screens on.
- 4096040: Pressing a title bar or tab inside a selected group selects just that window. A title bar's float and fullscreen buttons act on their own window, never the selected group, and a tab of a floating group tiles alone. `Stage` takes `onBarPress`, and `WindowAction.WindowBarPressed` is new.
- 570e7bb: Tabs, title bars and the browser's address bar share one look. Titles are 13px with 16px icons. The open tab, the focused title bar and the browser toolbar are one surface (white in light mode) on a darker tab strip, which resting title bars match. A tab shows its float and maximize buttons only under the pointer, and a hidden tab its close button, so titles get the room. The address field is a 13px, tinted, edgeless field until clicked; the padlock is gray; zoom controls show only while a page is zoomed. `Autocomplete` takes `filled`.
- d862eaa: Browser windows show a brief popover over the page when the zoom changes or a download finishes, including app windows and fullscreen pages.

### Patch Changes

- a62f35a: Bar item text (battery, keyboard layout, Gmail, mode, tray letters) is 13px, like the clock. New `fontSizes.ui` token (13px), the desktop's one text size.
- 59b3d65: Center a tab's close button on the tab, level with its title.
- f15f43a: The clipboard history is wider and shows more of each copy: up to four lines of text with its line breaks, and a larger image preview beside its size. What is on your clipboard gets its own group above what was copied before. The compositor previews 480 characters and makes thumbnails up to 256 px. `RowTile` drops its `picture` prop.
- bb92965: Windows moving into a new split or between tiling and floating no longer stretch their contents. The window's box eases into place and crops the contents, which stay at their real size.
- 1062efc: A workspace switch slides normally onto a browser window whose page has a dialog, file picker or find bar open.
- e455955: `domicile open <file|folder|url>` opens anything: a web link in a browser window, anything else with its type's default from `mimeapps.list`, supertypes counted (a `text/plain` default opens Markdown and source code). `domicile open --app <url|module>` opens a site or app module as an app. Domicile's `xdg-open` and the launcher's Enter run it, so apps, terminals and the launcher agree. `open-url`, `open-app` and `run-app` are gone: use `open` and `open --app`.
- 7c948b4: A tab dragged along its strip slides into each new slot instead of jumping there.
- f3cb310: Dragging a window from a drop zone onto a tab strip fades the zone out and the insertion line in, instead of stretching one into the other.
- 62a671f: An extension's `sidePanel.open()` opens its side panel as a tiled window of its own, with no address bar, so Phantom, which opens in its side panel by default from 26.37, opens again. A popup an extension asks for opens under the icon that was clicked, on that monitor, not on the focused one; the tray state gains `clicked`.
- 56e1c22: File picker polish:
  
  - New folder button, and a Hidden files toggle (Ctrl+H).
  - The listing updates when the folder changes.
  - The save name box no longer walks a `/`.
  - No key help in the sidebar; full-size sidebar buttons.
  - Portal labels drop GTK's `_` access key marks ("_Save" shows as "Save").
  - `System.createDir` (`create_dir`) makes a directory. `FileRequest.list` is replaced by `FileRequest.folders` (`systemFolders` in `@domicile-desktop/component-library/folders`).
- e0bf6c2: Keep keyboard focus and stacking on a floating window while it is dragged toward another screen, until its center crosses.
- 7646678: Dragging a floating window to another screen keeps it selected, even while the pointer is still on the screen it left.
- 920763e: A float that trades places with another moves as one: its hidden tabs and nested groups' tabs, strips and wells move with its open tab.
- 98d378e: A page's window opened at a size, such as a Slack huddle, opens floating at that size instead of stretched into a tile.
- 83f9f2d: A floating window dragged over the edge of its monitor stays over the next monitor's floating windows: floats on the monitor with the keyboard stack over every other monitor's.
- 64b22f3: Focus follows the pointer while Meta is held.
- 542a309: Focus follows the pointer into a window however slowly it moves.
- a390b06: A selected tab group keeps its selection tint while fullscreen.
- c9c75a8: A tab group's fullscreen button leaves the selection on the open tab instead of moving it to the group.
- 8bc5b85: Dragging or resizing a window repaints far less: each part of a held window gets its own layer, and the scratchpad's `--lift` is set only while it slides, not on every pointer move.
- 6730912: A browser window hidden behind a tab can be screenshotted, previewed and shared: the engine lists it as `isCaptured` while a capture runs, and manganese keeps it laid out under the shown tab. The screenshot and share pickers keep their size when a pick shows a preview. A shared screen's cursor reaches consumers that read it as metadata, such as Chrome.
- 7a29c8f: Icons in the bar, quick settings and level notices move when their state changes or they are pointed at: the bell swings, Wi-Fi arcs fill out, Bluetooth dots slide out, speaker waves pulse, a slash draws across what is off, the dark mode sun turns to a moon, and more. New `Animated*Icon` components and `_controlHover` / `_controlActive` conditions in the component library. The notifications bar item no longer exports a Panda preset.
- 9b8a4f0: Keep split sizes when `move <direction>` takes a window out of one group and on into the next.
- 452a746: The focused window's ring shows in light mode: a solid accent ring with a pale outer band replaces the faint glow.
- 1ad2756: Volume, microphone and brightness keys show the new level in a notice on the focused screen.
- 93f015d: A page can ask for window management, local fonts, idle detection and automatic downloads. The shell asks the user, and Settings and the site panel show each.
- e781b22: Moving a window into or out of a group nested in a tab moves only that window: the outer tab strip no longer flies out of or into the group's well, and the group's tab eases to its new slot instead of jumping.
- 6b2a242: Nested tab groups animate and light properly: a tab switch or new window in a nested group no longer zooms its strip in from the outer group's, switching away from a nested group no longer shrinks its windows away, and a group selected inside a tab is lit around its own windows.
- 9a0cf19: A divider marks off a tab group's new-tab button from a hidden last tab, as between two hidden tabs.
- 2425185: Keep a newly opened window in front when the window it opened over asks for the keyboard it already has, as when the launcher or drawer closes.
- 1fcf33a: The notification drawer opens as a panel under the bell, like quick settings, instead of sliding in from the screen's edge. Its sections have clearer headings, inbox rows are tighter, and each notification sits on its own tile. "Clear all" is in a quieter footer. An inbox's page, such as Messages, widens the panel and has a back button.
  
  `NotificationsDrawer` (from `notifications-context`) now holds a popover `handle` that every bell opens, in place of `open(screen)`. `NotificationDrawer` takes `handle`, `onOpen(screen)` and `onClose()` in place of `onOpenChange`.
- c4b7781: Keep a tab broken out of its group opaque while it grows into a title bar.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- d95ffb2: Fix a zoom right after a finished download's notice faded showing that notice again instead of the zoom level.
- 48ab992: A browser window's file picker keeps the keyboard when the waiting page takes focus, so typing a name works after saving from the PDF viewer.
- 3bb9bd5: A download's file picker starts in the download folder (`XDG_DOWNLOAD_DIR`). The file chooser event has `currentFolder`.
- d80e2f5: Popups stay inside their window. `PopupBoundary` keeps every tooltip, popover, menu and list inside it within its box; `Popover` and `Tooltip` take `spansWindows` to leave it. Each window and tab keeps its popups inside its frame, so a tab's tooltip no longer covers the windows beside it. `test-support/popup-layout` fakes the layout a popup is placed by.
- 58d2cfe: A browser window's zoom popup no longer closes when Reset is pressed, and stays up while the pointer is anywhere over it. Its zoom and downloads popups close when another window takes the focus or another tab covers the page. A download's name runs into the room its buttons take until the pointer comes. `Popover` takes `onHoverChange`.
- 2fe5852: Everything that took `system(domicile)` takes `desktop(domicile)`, or the namespace it calls.
  
  - SDK: `keyboard.keymaps` and `keyboard.selectKeymap`. `watchMenu`, `readIconTheme`, `watchIconTheme` and `previewFile` take `{ dbus }` or `{ files }`. `MenuSystem`, `IconThemeSystem` and `PreviewSystem` are `MenuDesktop`, `IconThemeDesktop` and `PreviewDesktop`.
  - system-apps: functions take `AppsDesktop` (`./apps-desktop`). `./fake-system`'s `fakeSystem` is `./fake-desktop`'s `fakeDesktop`.
  - component-library: `AppChooser`'s `system` prop is `domicile`; `PortalDialogs`' `systemOf` is `desktopOf`, and its `host` is a whole `DomicileHost`; `systemFolders` is `desktopFolders`, over `domicile.files`; `usePictureUrl` and `useApps` take `domicile.files` and `AppsDesktop`.
- 50f2549: `search-clipboard` (Meta+Shift+Space) opens a private window when the active window is private.
- 45c846a: The Meta+A selection tint covers a tab group's open tab too.
- 0bbe0f9: An accent tint covers the container Meta+A selects, tabs and windows included. It replaces the accent line along a selected group's tabs.
- acfe355: A tab sent to another workspace shrinks and fades away with its window, as a sent window does, rather than closing up as if closed. A tab group sent away leaves as one.
- ca8979b: Meta+A and Meta+Shift+A skip a tab group holding one window, so selecting up from a lone window selects the windows around it.
- dc66097: Smooth layout eases, such as toggling floating: the page no longer waits for a client to draw before the ease starts, no frame is stretched, and a shrinking window crops its contents instead of showing a gap inside its edge.
- 25b9bd3: Draw the Sound panel's device pickers as soft rows that match the panel.
  
  - `component-library`: `Select` takes `surface`: `field` (the default), `filled` (a soft row sized like a panel's `ListRow`, with an up-and-down caret) or `quiet`. `surface="quiet"` replaces the `quiet` prop. Inside a panel over the wallpaper, its list is dark in either theme, as the panel is.
  - `manganese-bar-module-volume`: the speaker, microphone, app and sound card pickers are `filled`.
  - `manganese-window-management`: site permission pickers use `surface="quiet"`.
- 6a34b99: Pressing or dragging the empty end of a tiled tab strip no longer selects the whole group. It focuses the open tab and keeps any selection already around it; the drag still moves the whole group.
- da8b0a7: Dropping a dragged tab group no longer selects the whole group. The group's open tab is focused, and the group stays selected only if it was selected before the drag.
- 48d5b1a: A tab moved out of its group grows into its title bar from the whole tab strip, so the desktop no longer shows through beside it.
- 559480f: Show the grabbing pointer only once a dragged window moves, so a click on a tab or title bar shows none.
- f45bf2b: Dragging a window over any part of a tab strip adds it as a tab beside the nearest tab, shown as a line between the tabs. The drop overlay is drawn over open tabs.
- 078546d: A window dropped into a tab group no longer leaves the group's tab rail see-through while the window's old rail flies over to it.
- 46f285a: Keep a tab group's focus glow steady while its tabs are reordered, instead of flashing.
- b741b92: The title of the window being worked in keeps its heavier look without shifting sideways when focus moves: a stroke under the letters replaces the medium weight. Adds the `borderWidths.fauxMedium` token.
- 0c58b28: `pointer.warp` takes an `unlessOver` box: the engine leaves the pointer where it is while it is over that box, including over a browser window's page, which the shell cannot see. Manganese passes the newly focused window's frame, so the pointer stays put when it is already on that window.
- d3847ed: The pointer stays put when focus moves to a window that lands under it, title bar included, such as a neighbor sliding in after a close.
- eb6b52a: Dragging a browser window's edge no longer holds the whole desktop to the page's pace. While a `<webview>` has the `resizing` attribute, as an `<app>` already could, the page's latest frame stretches to each new box at once instead of the desktop waiting for the page to draw at it. Manganese sets it on every browser window during a resize.
- 63728a9: Window and browser icons move too. Tabs and title bars: Close snips, New tab reaches out, Float's windows lift apart and gather into Tile's squares, Maximize's corners push out and travel into Restore's, and a group's new layout builds in. Browser toolbar: Back and Forward dart, Reload winds and spins into Stop, zoom's minus and plus draw in and reach out, the lock snaps shut on a secure page, site settings' knobs slide, and each new download drops into its tray. New `AnimatedCloseIcon`, `AnimatedPlusIcon`, `AnimatedMinusIcon`, `AnimatedFloatIcon`, `AnimatedMaximizeIcon`, `AnimatedLayoutIcon`, `AnimatedCaretIcon`, `AnimatedReloadIcon`, `AnimatedLockIcon`, `AnimatedSlidersIcon` and `AnimatedDownloadIcon`, and a `direction` for icon parts.
- bc587f5: A browser window's zoom popup is drawn inside the window, over its page only, instead of in a portal over the desktop. Pressing Reset no longer closes it before the press lands, and it no longer flashes over another window when windows switch.
- Updated dependencies [bafd922]
- Updated dependencies [fe90bca]
- Updated dependencies [77fd631]
- Updated dependencies [9e60e1e]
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
  - @domicile-desktop/manganese-bar@1.1.0
  - @domicile-desktop/manganese-host@2.0.0
  - @domicile-desktop/system-apps@1.1.0
  - @domicile-desktop/manganese-page-requests@1.1.0
  - @domicile-desktop/manganese-address@1.0.1

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- c705ff5: `loadEmittedStylesheet` removes its stylesheet once the enclosing file or `describe` has run. Test files share one document, so stylesheets left behind slowed every later file's style lookups until `BrowserWindow`'s context-menu tests timed out in CI. `BrowserWindow`'s tests load it only where they read a style.
- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
  - @domicile-desktop/manganese-address@1.0.0
  - @domicile-desktop/manganese-bar@1.0.0
  - @domicile-desktop/manganese-host@1.0.0
  - @domicile-desktop/manganese-page-requests@1.0.0
  - @domicile-desktop/sdk@1.0.0
  - @domicile-desktop/system-apps@1.0.0
