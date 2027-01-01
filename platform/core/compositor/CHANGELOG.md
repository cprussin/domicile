# @domicile-desktop/compositor

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.

### Patch Changes

- 86b0209: On a desktop that composites on the CPU, an XRGB8888 window goes to the engine as opaque ARGB8888, so Qt apps and llvmpipe GL clients no longer show red and blue swapped.
- 9dbdd36: The screens blank and lock again after a script that asks `org.freedesktop.ScreenSaver` to keep them on exits at once, and after xdg-desktop-portal restarts while an app keeps them on.
- ad34b06: A file an agent opens in an app you already have running, such as Emacs, opens on the agent's own workspace.
- 66e48c0: When the compositor cannot join a restarted engine, the next page that says hello has it try again, instead of leaving every window blank.
- 89f0f95: A window drawn in shared memory, such as foot, is copied to the GPU only where
  it changed, instead of whole on every frame.
- 9e97085: A desktop whose browser died before its broker answered stays black no more. Such a browser never said `disconnected`, and the compositor knew an engine's pid only from its first page, so the restarted engine's page read as the dead one's and was never joined. The engine library now names the browser it dialed (`domicile_engine_browser_pid`, from `SO_PEERCRED` on the broker socket), and the compositor compares against it from the start.
- 6081abd: A cursor a game or a Wine program draws is the right size on a display with a fractional scale, such as 150%, and clicks land where it points.
- 41d7119: Apps opened after the GPU process crashes and comes back can hand over GPU buffers again.
- 564c964: Settings' Profiles and Extensions pages, and every page over a module config, show a change once the desktop has taken it up. Pointer themes in `~/.icons` are listed.
- 0db21ed: No key or modifier stays down in a window: a key sent down twice is one press, and a key held as an input method takes the keyboard comes up in the window that heard it. An agent's second release of a key is dropped.
- b204582: - Locking lets go of a held mouse button, closes open menus and keeps the keyboard out of an app whose agent leaves.
  - A dictation of several minutes reaches the editor instead of being lost.
  - `domicile type --window` finds a window an agent is using, after a page's text field had the focus.
  - A screen recorder using wlr-screencopy keeps running when its monitor changes size.
- a97ccdb: The launcher keeps the lock's state through a compositor restart.
- d3eca6c: A screen share into shared memory no longer waits for the GPU or copies its frames on the compositor's main thread, so the desktop stays smooth while one of a large monitor runs.
- 147efdf: A night-light tool's gamma table is read no further than the display's own length.
- 00a65e7: A NUL character in a page's text field no longer crashes the desktop while an input method or the on-screen keyboard runs.
- a8addc4: An app that opens while no connection can be accepted connects once one can.
- 8fa0909: A display profile can name a virtual monitor (`virtual-<n>`) to place it, so a headless desk of virtual monitors is laid out like real monitors. `domicile configure-display` finds virtual monitors too.
- 2f21760: Middle click in a browser window no longer pastes a selection its app cleared, nor a password once the app it came from has closed.
- 89f0f95: A window whose client declares it opaque (`wl_surface.set_opaque_region`), as
  terminals do, is drawn opaque though its buffer has alpha, so the page under it
  is not drawn again each time it changes.
- 7a54c77: A chord whose letter, digit or symbol the keyboard layout can't type, such as `Meta+l` on a Russian one, is on that character's keys of a US keyboard instead of doing nothing.
- 48f069f: At most 64 copies and pastes run at once, sharing what was copied.
- 41d7119: Text copied on a remote desktop now pastes into browser windows and shows in the clipboard history.
- 558ea38: With an input method such as fcitx5 running, a page hears a shortcut key such as `/` come up after it opened a text field. It took the key as held.
- 00a65e7: A paused `domicile subscribe` no longer stops the shell hearing of windows, focus and the lock. The desktop disconnects a subscriber that stops reading.
- e93fb15: A desktop that ends while locked asks for the password on the console it was started from.
- 41d7119: A menu made of several surfaces shows all of them in its first frame.
- c195859: A remote desktop client that sends keysyms types the case it asks for while Caps Lock is on, unless it holds Shift itself, and a letter typed as its right Shift comes up is no longer a capital.
- 0f3235c: Sharing part of a window with a denser subsurface, such as a video, casts the part picked on its preview, instead of another part or the whole window.
- 19a6863: A release build no longer reads the development switches that cast a window or monitor without the screen-sharing portal (`DOMICILE_CAST_*`) or probe what the engine draws (`DOMICILE_SPIKE_*`). They still work in a debug build.
- 00a65e7: The desktop no longer waits for rtkit when the engine restarts, so a slow one doesn't hold up input and frames.
- 38f7d43: An agent you share only some windows with can't close a window without naming it, so narrowing what an agent reaches holds for the window its keyboard was in too.
- 4d137be: A system call the compositor can't read fails `InvalidInput` with why, where it
  never settled. Claiming links of a scheme that `domicile open` opens itself
  fails, where it heard nothing.
- c354742: A print job's page ranges go to CUPS in order and joined where they share a page, as IPP requires. CUPS refused a job for pages typed as `5, 1-3`.
- 8fa0909: The engine captures each monitor at most at its refresh, and a monitor or region cast sends at most its monitors' fastest refresh, or the consumer's maximum when that is lower, instead of always the consumer's maximum. A refresh change restarts the capture at the new rate and re-paces the cast.
- 31c0162: A window or menu moved to another screen is told it entered the new screen before it is told it left the old one, so it is never on no screen.
- 4ec3153: A tiled window that draws another size after a focus change is configured again at its tile's size, instead of staying stretched.
- e6dc4ee: A window that asks for fullscreen or another state before it first draws is reported to the shell after the window, not before it.
- 41d7119: A window closing in the background no longer takes the keyboard from the window you are typing in.
- 41d7119: An app that resizes its shared memory to nothing, or names a kind of text field this version doesn't know, no longer takes the whole desktop down.
- 9dbdd36: When a film or call that held off both idle timeouts ends, the lock screen is drawn before the screens go dark. A shell's `idle` also follows an app lighting or darkening the screens.
- e9d9b7f: - Push-to-talk held as the shell reloads ends, instead of leaving your microphone open.
  - Locking the desktop, or reloading the shell, while another computer has your keyboard and mouse no longer leaves Meta or Shift held down on it.
- 605735f: After the engine restarts, a window whose popup had moved shows at once, instead of waiting for a frame the new engine never makes.
- 8d0998a: The compositor passes the lints of Rust 1.101. Nothing it does changes.
- ff8cb3b: Num Lock works in web pages and the desktop's own text fields when you log in to Domicile directly, so the number pad types digits.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- ed38eaf: Filling in a login works in Qt apps with no agent connected, and one element an app can't describe no longer hides its form.
- 002619d: The memory a cast or a software-drawn window is written into is sealed at its size, as PipeWire seals its own.
- 35adf61: An app starts in the folder its desktop entry's `Path=` names, so Wine programs and games that keep their files there find them.
- 014cd90: After the compositor restarts, a click on a notification no longer reaches a site or app whose own notification is gone.
- 9dbdd36: Saving a keyboard layout xkb does not know keeps the keymaps the desktop had, instead of crashing the compositor and closing every window.
- 9dbdd36: A laptop panel turned off with `domicile configure-display eDP-1 disable` or `domicile sleep-displays eDP-1` lights again when it is the only monitor left: at once after `disable`, and on the next input after `sleep-displays`.
- 41d7119: A large copy an app is slow to hand over no longer replaces something you copied after it.
- a2b799c: Clicking or typing in any window an agent was using takes it over with "Give back", even one the agent only read or acted on by ref. Until it's given back, the agent waits, and is told to read the window again before acting on it.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 41d7119: A window that changes its color space no longer leaves its old buffers imported in the GPU process.
- bafc166: With an input method such as fcitx5 running, the first Enter you press in an app you just opened from the launcher works.
- 3768ae7: The desktop no longer freezes behind a page that is slow to read, or that itself waits on the desktop, when an app holds off idle, the keyboard layout changes or the on-screen keyboard's text field does. The thread that writes to pages now tells them.
- 41d7119: A screen recorder that makes a new buffer for each frame no longer grows the compositor's memory, or is sent a frame in a buffer it destroyed. One that asks for frames and never copies them no longer keeps its recording open.
- 0f3235c: The user's clicks and keys in a window they already took from an agent no longer stop the agent's input elsewhere, and a window an agent starts takes the agent's keyboard out of the browser page it was typing in.
- a0b854a: A login whose config has a mistake starts on the last config that worked, or the defaults, and a notification says why. If the config module or its shell does not build, it starts on manganese. A config named with `--config` is still refused.
- 33cc054: A window shared by itself draws at most 60 times a second while every screen is off, instead of as fast as it can.
- 56128a4: An app that clears what it copied after you moved to another window, as a password manager does after a while, leaves the clipboard empty. Its copy came back at the next paste.
- 2a89fb2: Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
- 1d9313e: Filling in a login finds the fields of Flatpak apps, and `domicile accessibility` reads their windows. A Flatpak app is on the accessibility bus by its sandbox's proxy, so its window is matched by the running sandbox both are in.
- 2af23a9: A native window's keys carry the modifiers held and Caps Lock as the page saw them, so one pressed before the window had the keyboard still counts. A key typed after the page moves the keyboard twice goes to the last window it asked for.
- ce475e8: The clipboard history gives the shell a copied web address whole, up to 16,384 characters, so opening the one on the clipboard no longer cuts it at 480.
- 00a65e7: A notification no longer freezes or crashes the desktop. One whose picture is on a network mount that is gone is shown without it after a second, and one that names the id of a portal's notification gets its own instead of replacing it. A picture named by a `file://` address with escaped characters is drawn.
- b204582: Ctrl-C in `domicile dev` while the engine restarts waits for it, and goes back to the shell it replaced. The password prompt on a console checks with the config the lock screen used, whatever the file says since. `--help` after a value shows help in `trace`, `screenshot --fit` and `open`. A config with a syntax mistake is named when `domicile` starts with no shell given.
- 15bffdd: A desktop with no native window open uses about 15 MB less memory: the compositor loads the graphics driver when an app's window or a screen capture first needs it.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 86b0209: The compositor restarts a portal frontend that started before it, whose ScreenCast reported version 0 and no cursor modes, so OBS's screen capture no longer fails with "Unavailable cursor mode 1".
- 9e97085: Clicking or typing in a browser window an agent used by ref or earlier takes it back, as it does in a native window: the agent's mark goes.
- 9dbdd36: The compositor raises its limit on open files, so many windows, or one app that leaks buffers, no longer end the desktop at the next client to connect. Programs it starts keep the limit it was started with.
- 41d7119: A window or menu an app hides without closing it now leaves the desktop and no longer keeps the screens on. The app can show it again.
- 89f0f95: Windows stop drawing while every screen is dark: their frame callbacks wait,
  as a hidden window's do, until a screen lights.
- ce3558a: The freeze and noise tests use nothing the security gate counts as native code
