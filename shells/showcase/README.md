# Showcase shells

Three complete desktops that look nothing like manganese, to show how far a
shell can go.

| Shell | |
|---|---|
| [Stipple](stipple/README.md) | Black and white. Every app and web page is drawn in dots, live. |
| [Nightjar](nightjar/README.md) | A tiling desktop drawn as one terminal, run from a command line. |
| [Atlas](atlas/README.md) | Windows on one big map. They stay where they are, and you travel. |
| [kit](kit/README.md) | What the three share. It has no look of its own. |

- They use only packages anyone can install from npm, and plain CSS.
- None has a system tray, picture-in-picture, extension popups or clipboard
  history. Manganese shows how each is done.

Run one from a checkout:

```sh
bun run --filter @domicile-desktop/shell-stipple start:dev
```

[SDK-GAPS.md](SDK-GAPS.md) lists what was harder than it should be.
