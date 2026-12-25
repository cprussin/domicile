# Stipple

A desktop in black and white pixels, with a menu bar. Every app, page and
video is drawn in dots, live.

- **View** picks black and white, grays or color, and the desktop's pattern.
- Drag a title bar to move a window. Double-click it to roll the window up.
- Zooming boxes show where a window opens from and closes to.
- Notifications are alerts. Ones put away wait in Letters.

| Keys | |
|---|---|
| Super + Enter | Terminal |
| Super + D | Find an app |
| Super + B | New page |
| Super + M | Fill the screen |
| Super + S | Roll up |
| Super + F | Full screen |
| Super + Tab | Next window |
| Super + W | Close |
| Super + L | Lock |

`domicile send-shell look one-bit|grays|color` changes the look from a script.

## Layout

| Path | What |
|---|---|
| `src/Desktop.tsx` | The desk: windows, menus, alerts, lock. |
| `src/patterns/` | The dots blended over every app, and the desktop's patterns. |
| `src/frames.ts` | Where each window is, and rolled up or filling the screen. |
| `src/sprites.ts` | The icons, drawn as text. |
| `src/stipple.css` | The look. |

What it shares with the other showcase shells is in [the kit](../kit/README.md).
