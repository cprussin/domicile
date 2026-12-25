# Atlas

A desktop on one big map. Windows stay where you put them, and you travel.

- A window opens in clear ground near the one you are in, and the view goes
  there.
- Drag the land to look around, or click the small map.
- **Whole map** shows everything. Click a window to go to it.
- Name places and stick notes on the map. They are kept.
- A dotted trail joins a page to the one it was opened from.
- **Super + D** goes to a window, a place, a square such as C4, or an app.

| Keys | |
|---|---|
| Super + Enter | Terminal |
| Super + D | Go to, or open |
| Super + O | Whole map |
| Super + arrows, or H, J, K, L | The nearest window that way |
| Super + Shift + the same | Move the window |
| Super + Tab | The window before this one |
| Super + N | Note |
| Super + P | Name a place |
| Super + 1 to 9 | Go to a named place |
| Super + -, =, 0 | Zoom |
| Super + B | Web page |
| Super + F | Full screen |
| Super + M | Messages |
| Super + W | Close |
| Super + Escape | Lock |

## Layout

| Path | What |
|---|---|
| `src/Desktop.tsx` | The desk: map, windows, find box, lock. |
| `src/sheet.ts`, `src/camera.ts` | The map's squares, and the part in view. |
| `src/terrain.ts`, `src/Land.tsx` | The land and its contour lines. |
| `src/placing.ts`, `src/windows.ts` | Clear ground for a window, and the way to the next. |
| `src/trail.ts` | The dotted trails. |
| `src/kept-sheet.ts` | What is kept: windows, places, notes, view. |
| `src/atlas.css` | The look. |

What it shares with the other showcase shells is in [the kit](../kit/README.md).
