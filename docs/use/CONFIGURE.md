# Settings and the config file

Everything you can set is in two places: the **Settings** app, and a config
file. They are the same settings, so use whichever you like. Each guide page
shows both.

![The Settings app](../media/tour-settings.png)

## The Settings app

Open **Settings** from the launcher. A change applies at once and is saved to
your config file, which the first change creates.

| Page | What's there |
|---|---|
| Appearance | [Theme, accent color, contrast, motion, icons, fonts, wallpaper](APPEARANCE.md) and the [clock](TOP-BAR.md#the-clock) |
| Displays | [Monitor profiles](MONITORS.md), the [night light and automatic brightness](MONITORS.md#night-light) |
| Keyboard | [Layouts](#keyboard-layout) |
| Touchpad & mouse | [Speed, scrolling, clicks and the pointer](#touchpad-and-mouse) |
| Power & lock | [Blank and lock when away](LOCK-AND-IDLE.md) |
| Apps | [Apps to start when you log in](#start-apps-when-you-log-in), [files left out of the search](LAUNCHER.md#leave-files-out), [what apps are asked not to do](#privacy), and [dictation's speech-to-text program](DICTATION.md#use-another-speech-program) |
| Profiles | [Browser profiles](BROWSER.md#profiles) |
| Privacy | [What sites can learn about you](BROWSER.md#privacy), and [what they may do and store](BROWSER.md#history-and-site-data) |
| Extensions | [Browser extensions](BROWSER.md#extensions) |
| Agents | [Agents](AGENTS.md) that can use the desktop |
| What shells can do | [What a shell you installed may use](#what-shells-can-do) |
| Advanced | The config file, in a text editor, and [logs to send with a bug report](TROUBLESHOOTING.md#still-stuck) |

### Chromium flags

Settings › Advanced › Chromium flags lists the browser's experiments. Search
for one, choose an option, then press **Restart browser**. Your apps stay open.

- Flags that would weaken a protection, or that do nothing here, are locked and
  say why.
- If a flag stops the browser from starting, the desktop starts without your
  flags, and Settings says so. Reset the one at fault there.

### What shells can do

Domicile asks before a shell you installed first runs, with a switch for each
private thing it wants. A shell that needs only some websites, such as your
mail's, has a switch for each of them. To change your mind, open Settings › Privacy › What
shells can do. A switch works right away, and the shell keeps running.

Domicile's own shells don't ask.

## The config file

`~/.config/domicile/domicile.json`. The desktop reloads it when you save;
windows stay open.

```json
{
  "$schema": "https://domicile-desktop.com/config.schema.json",
  "shell": "@domicile-desktop/manganese",
  "theme": { "mode": "dark" },
  "idle": { "blank_after_seconds": 600, "lock_after_seconds": 900 }
}
```

- `$schema` lets your editor complete and check it.
- After a mistake, the last good settings stay, also the next time you log in.
  A notification says what to fix.
- `domicile check-config ~/.config/domicile/domicile.json` checks it.
- If the file is read-only, as with home-manager, a change in Settings lasts
  until the desktop restarts or the file changes that setting. Settings marks
  each one, with **Reset**.

### Shells from npm

A shell stays at the version you first ran.

- One you ran by its version, such as `domicile my-shell@2.4.0` from the
  website, updates when you run a newer one the same way.
- `domicile update-shell` lists the ones with an update.
- `domicile update-shell my-shell` shows what the update changes, then asks
  before it switches.
- Domicile says which project published a shell, if its author signed it. That's
  where the shell came from, not a promise that it does no harm.
- If an update comes from someone else than before, ask the author before you
  switch. Someone may have taken over their account.
- `"min_release_age": 7` in the config file waits until a version has been out
  for 7 days.

### A config module

Keys, the top bar and floating rules are set in code. Rename the file to
`domicile.tsx` and export the settings and the shell:

```tsx
import { runManganese } from "@domicile-desktop/manganese";

export const theme = { mode: "dark" };
export const Shell = runManganese({
  // keybindings, bar, floating, applications, wallpapers
});
```

- The desktop loads it when you rename it, and again whenever you save.
- Keep one config. With two, the desktop starts on the last settings that
  worked, and a notification names the files.
- Each export other than `Shell` is a section of the JSON.
- Settings shows what it evaluates to, and its **Advanced** page edits it. Other
  pages' changes last until the desktop restarts.
- For completion in your editor: [Types](../SHELL-CONFIG.md#types-and-schema).

### Home-manager

On NixOS, `programs.domicile.settings` writes the file:

```nix
programs.domicile.settings.theme.mode = "dark";
```

`programs.domicile.configDirectory = ./domicile;` builds a config module
instead. See [SHELL-CONFIG.md](../SHELL-CONFIG.md#home-manager).

## Keyboard layout

<!-- tab: Settings app -->

The desktop starts on the layout your computer was set up with. To change it,
open **Settings**, then **Keyboard**. Set the **Layout**, such as `us` or
`de`, and the **Variant**, such as `dvp` or `colemak`. **Options** takes xkb
options such as `caps:escape`.

To switch between layouts, add a keymap for each under **New keymap**. The
desktop starts on the first.

<!-- tab: Config file -->

```json
{ "input": { "keyboard": { "xkb_layout": "us", "xkb_variant": "dvp", "xkb_options": ["caps:escape"] } } }
```

To switch between layouts, list them as keymaps. The desktop starts on the
first:

```json
{
  "input": {
    "keyboard": {
      "keymaps": [
        { "name": "dvp", "xkb_variant": "dvp" },
        { "name": "us" }
      ]
    }
  }
}
```

<!-- /tabs -->

With more than one keymap, the [top bar](TOP-BAR.md) shows which you are on.
Click it to pick another.

## Touchpad and mouse

<!-- tab: Settings app -->

Open **Settings**, then **Touchpad & mouse**. A change applies to every
touchpad or mouse you have, at once.

<!-- tab: Config file -->

```json
{
  "input": {
    "touchpad": { "natural_scroll": true, "speed": 0.3, "click_method": "clickfinger" },
    "mouse": { "accel_profile": "flat" }
  }
}
```

Every key: [touchpads and mice](../SHELL-CONFIG.md#touchpads-and-mice).

<!-- /tabs -->

## Start apps when you log in

<!-- tab: Settings app -->

Open **Settings**, then **Apps**, and **Add a command** under **Open at startup**.

<!-- tab: Config file -->

Each command is a list: the program, then its arguments.

```json
{ "startup": { "commands": [["nm-applet"], ["sh", "-c", "syncthing --no-browser > /dev/null"]] } }
```

<!-- /tabs -->

These run once when you log in, not when you save. Apps in
`~/.config/autostart` start too.

## Privacy

<!-- tab: Settings app -->

Open **Settings**, then **Apps**. Under **Apps may**, turn a switch off to ask
apps not to use the camera, the microphone, your location, sound, printing,
saving files or opening other apps.

<!-- tab: Config file -->

```json
{ "lockdown": { "disable_camera": true, "disable_microphone": true } }
```

The others are `disable_location`, `disable_sound_output`,
`disable_printing`, `disable_save_to_disk` and
`disable_application_handlers`.

<!-- /tabs -->

Apps that support this follow it. It doesn't stop an app that ignores it.

Every setting, in full: [SHELL-CONFIG.md](../SHELL-CONFIG.md).
