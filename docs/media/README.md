# Docs media

Screenshots and videos for the docs and landing pages. Every file here is
captured by a script, never by hand, so it can be retaken for each release.

- **Retake them:** run the `Docs media` workflow (`.github/workflows/docs-media.yml`)
  on a branch. It captures on `crux` and commits the results to that branch.
  A pull request that changes a scene does the same.
- **Serving them:** the `Docs media upload` workflow
  (`.github/workflows/docs-media-upload.yml`) puts each file on R2 under its
  hash. The site links there (`media.domicile-desktop.com`), so deployments
  don't carry the files.
- **Locally:** `site/scripts/docs-media.sh [scene...]` on a machine with a GPU.
  Without a DRM render node, app windows come out blank.

## Scenes

A scene is `site/scripts/docs-media/scenes/<name>.sh`, plus an optional
`scenes/<name>/` directory for its shell and fixtures. It runs in its own
nested sway with these helpers (`site/scripts/docs-media/lib.sh`):

| Helper | Does |
|---|---|
| `desktop <shell>` | Starts `domicile` on a shell and waits for it to join the compositor. |
| `app <command...>` | Starts a Wayland client on the desktop and waits for its window. |
| `settle <seconds>` | Waits for windows to map and draw. |
| `site_loaded` | Waits for the website in a scene's own shell, which logs "the site loaded" when its `<webview>` stops loading. |
| `shot <name>` | Writes `<name>.png` with `domicile screenshot`. |
| `record <name> <seconds>` | Writes `<name>.webm` and `<name>.mp4`, muted. |
| `record_start <name>`, `record_end` | The same, from one to the other. |
| `caption <text>` | Shows `<text>` at the foot of the recording, for the key pressed next. |
| `keys <wtype args...>` | Types into the desktop, then waits `KEYS_SETTLE` seconds (1 unless the scene sets it). |
| `click <x> <y>` | Clicks at a point on the output, with a virtual pointer. |
| `config <json>` | The desktop's config, written before `desktop`. Without it the desktop has none. |
| `agent [--remember] <name>` | Lets agent `<name>` in to the whole desk, its session in `$AGENT` for `--agent`. With `--remember`, before `desktop`, it is let in without the dialog. Each line written to fd 8 shows in the bar as what it did. |
| `agent_glide <x1> <y1> <x2> <y2>` | Moves the agent's own pointer between two points over about half a second. |
| `hover <x> <y>` | Rests the pointer at a point, without a click. |
| `drag <x1> <y1> <x2> <y2>` | Holds the button from one point to another. |
| `press <window> <role> <name>` | Waits for an element in a window, or in `shell`, and clicks it. |
| `window_titled <title>` | Waits for a window with that title and prints its id. |
| `shell_spot <role> <name>` | Prints the middle of the shell's element with that role and accessible name, as `click` takes it. |
| `page_spot <window> <role> [name]` | The same for an element in a browser window's page. |

`shot`, `record`, `keys` and `click` fail the scene if the engine has exited:
`domicile` restarts it, so the capture would go on with a fresh desktop. A
scene whose engine exited prints the engine's fatal lines, however it ended.

`foot`, `nvim`, `wl-copy`, `grim`, `notify-send`, `ffmpeg` and JetBrains Mono are on `PATH` for every scene.

Real desktop apps, run as `domicile` runs them (Wayland only, in the scene's own home), each started and waited for like `app`:

| Helper | Starts |
|---|---|
| `game [WxH]` | SuperTuxKart, every kart driven by the computer. |
| `movie` | Big Buck Bunny (Blender Foundation, CC BY 3.0) in mpv, muted. `docs-media.sh` fetches it. |
| `blender_scene` | Blender on `fixtures/blender/scene.py`'s scene, its animation playing. |
| `photo` | GIMP on a photo from KDE's wallpapers, which `$PHOTO` names. |
| `document` | LibreOffice Writer on `fixtures/trip.html`. |

Show no Wikimedia site: its banners change with the season and the visitor.

## Files

| File | Scene | Shows |
|---|---|---|
| `hero.png`, `hero.webm`, `hero.mp4` | `hero` | The Domicile hero: SuperTuxKart, a web page and Big Buck Bunny in a three-pane shell. |
| `manganese-hero.png`, `manganese-hero.webm`, `manganese-hero.mp4` | `manganese-hero` | The manganese hero, from an empty desktop: Blender opened from the launcher, a web page opened beside it and Settings, then a notification. Captions name each key. |
| `tour-tiling.png`, `tour-tiling.webm`, `tour-tiling.mp4` | `tour-tiling` | Blender, GIMP and a film tabbed, then split, then one floated. Captions name each key. |
| `tour-browser.png` | `tour-browser` | LibreOffice beside a browser window. |
| `tour-launcher.png`, `tour-launcher.webm`, `tour-launcher.mp4` | `tour-launcher` | The launcher over Blender and a browser, then "set" typed. |
| `tour-clipboard.png` | `tour-clipboard` | The clipboard history with text and an image, over GIMP. |
| `tour-screenshots.png` | `tour-screenshots` | The screenshot dialog, over a film and a browser. |
| `tour-lock.png` | `tour-lock` | The lock screen, over a game. |
| `tour-web-apps.png` | `tour-web-apps` | A site opened as an app, beside LibreOffice. |
| `tour-notifications.png`, `tour-notifications.webm`, `tour-notifications.mp4` | `tour-notifications` | Two toasts arriving over a game, then the bell clicked to open the drawer. |
| `tour-bar.png` | `tour-bar` | The bar from just left of the clock to the right edge, over a film and a browser window. |
| `tour-settings.png` | `tour-settings` | The Settings app beside GIMP. |
| `tour-extensions.png` | `tour-extensions` | uBlock Origin Lite's popup, open from the tray over a browser window. |
| `tour-monitors.png`, `tour-monitors.webm`, `tour-monitors.mp4` | `tour-monitors` | Two monitors side by side, and SuperTuxKart moving from the left one to the right one mid-race, beside a browser window. |
| `configure-settings.png` | `configure-settings` | The Settings app's Appearance page, with the clock set to 12-hour. |
| `live-swap.png`, `live-swap.webm`, `live-swap.mp4` | `live-swap` | The Domicile page's live swap: SuperTuxKart beside asciiquarium in a terminal, then `domicile load-shell` stacks them. Both keep going. |
| `possible-css.png`, `possible-css.webm`, `possible-css.mp4` | `possible-css` | The Domicile hero: SuperTuxKart, Big Buck Bunny, a terminal aquarium and the NixOS wiki in a grid, restyled by one CSS rule after another. The shell shows each rule at its foot. |
| `possible-websites.png`, `possible-websites.webm`, `possible-websites.mp4` | `possible-websites` | Manganese: the NixOS wiki opened from the launcher beside LibreOffice, split, sent to workspace 2, followed and floated. Captions name each key. |
| `possible-blend.png`, `possible-blend.webm`, `possible-blend.mp4` | `possible-blend` | A desktop laid out as an article: text wraps around a terminal, the NixOS wiki as a figure, Big Buck Bunny under a blended heading, all scrolling together. |
| `possible-extensions.png`, `possible-extensions.webm`, `possible-extensions.mp4` | `possible-extensions` | Manganese with `examples/extensions/site-switcher`: its popup lists the websites on three workspaces, then a click switches to the NixOS wiki's. |
| `shell-quickstart.png` | `shell-quickstart` | The shell quickstart's example shell: nvim editing it, beside a film. |
| `tour-window-search.png` | `tour-window-search` | The launcher's `!t`, listing the open pages over the last one. |
| `tour-history.png` | `tour-history` | The browser's history, imported from a made-up Chrome profile, with its calendar and sites. |
| `tour-pick-elements.png` | `tour-pick-elements` | Two parts of a page picked, with a note. |
| `tour-markup.png` | `tour-markup` | An arrow and a box drawn on a screenshot before it is saved. |
| `tour-dictation.png`, `tour-dictation.webm`, `tour-dictation.mp4` | `tour-dictation` | Meta+M held over a note, and the words spoken typed into it. |
| `tour-passwords.png` | `tour-passwords` | The login panel over FileZilla, a username typed in it. |
| `manganese-bar-item.png` | `manganese-bar-item` | `examples/manganese/bar-item`: the time in Tokyo beside the clock. |
| `release-overview.png` | `release-overview` | Every workspace at once. |
| `release-agents.png`, `release-agents.webm`, `release-agents.mp4` | `release-agents` | An agent searching in its own window while you type in yours, then its window taken over. |
| `release-effects.png`, `release-effects.webm`, `release-effects.mp4` | `release-effects` | `examples/shells/effects`: the workspace cube, and windows closing in smoke, cloth and a swarm. |
| `release-window-effects.png`, `release-window-effects.webm`, `release-window-effects.mp4` | `release-window-effects` | Workspaces blurring as they slide, the overview, a theme change and a window dissolving. |
| `release-electron-closed.png`, `release-electron.png` | `release-electron` | Element before its menu bar shows, then with it under its tab. |
| `release-privacy.png` | `release-privacy` | A site's protections, open from the address bar's shield. |
| `release-profiles-closed.png`, `release-profiles.png` | `release-profiles` | A page in a browser profile, then the profile menu open. |
| `release-profiles-settings.png` | `release-profiles-settings` | Settings' Profiles page. |
| `release-scanner.png` | `release-scanner` | The Scanner app finding a crooked letter on the glass. |
| `release-colors.png` | `release-colors` | The desktop in its own colors, with Settings beside a document. |
| `gallery-<package>-dark.png`, `gallery-<package>-light.png` | `shell-gallery` | Each shell in [the gallery](/shells/gallery/README.md) with LibreOffice, GIMP and Wikipedia open. The scene writes `shell-gallery.json`, which names each listed shell's by hash. |
