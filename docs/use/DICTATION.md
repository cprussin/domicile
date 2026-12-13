# Dictation

Hold a chord, speak, and let it go: what you said is typed into the browser
window you were in, with no Enter after it. Manganese ships no speech
recognizer. You install one and name its commands.

Dictation is off until you turn it on.

## Name your recognizer

Set the commands under `shell_options`, in `domicile.json` or on the Settings
app's **Shell** page. This example uses [Voxtype](https://github.com/peteonrails/voxtype):

```json
{
  "shell_options": {
    "dictation": {
      "enabled": true,
      "start": "voxtype record start",
      "stop": "voxtype record stop",
      "cancel": "voxtype record cancel"
    }
  }
}
```

- Each command is split on spaces and run as it is, with no shell.
- `start` begins listening. `stop` ends it and must print what was said;
  manganese types that text. Spaces and line breaks around it are dropped.
- A recognizer that types the text itself as well would type it twice. Set it
  to print instead.
- With Voxtype, leave `external_trigger_silence_timeout_secs` unset: `0` stops
  the recording at once.

## Bind a chord

Bind a chord in your config module, `~/.config/domicile/domicile.tsx`. Hold
Ctrl, Alt or Meta in it, or the key also types into the window while you hold
it:

```tsx
import { runManganese } from "@domicile-desktop/manganese";
import {
  DEFAULT_KEYBINDINGS,
  dictation,
} from "@domicile-desktop/manganese-window-management/keyboard/commands";

export const Shell = runManganese({
  keybindings: {
    keybindings: { ...DEFAULT_KEYBINDINGS, "Ctrl+Alt+d": dictation() },
  },
});
```

The press sends `dictation start` and the release `dictation stop`, which you
can also send from a terminal with `domicile send-shell`.

## What goes in, and where

- The text goes into the browser window that had the keyboard when you
  pressed the chord, and only if it still has it when the text is ready. If
  you moved to another window or locked the desk, nothing is typed.
- Nothing is typed into app windows or terminals yet, nor into private
  browser windows.
- A second press while you are still dictating starts nothing.
- Nothing shows that dictation is listening yet.

[Keys](KEYS.md)
