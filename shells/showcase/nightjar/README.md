# Nightjar

A tiling desktop drawn as one terminal. Every edge sits on a character, and
apps and pages take the palette's color.

- **Super + D** opens the command line: type a command, an app or an address.
  Tab completes it.
- Nine sessions, like a terminal multiplexer's.
- `top` is a pane like any other.
- Palettes: `amber`, `green`, `ice`, `paper`. `tint` turns apps' coloring off
  and `scanlines` adds a tube's lines.

| Keys | |
|---|---|
| Super + Enter | Terminal |
| Super + H, J, K, L | Go to a pane |
| Super + Shift + H, J, K, L | Trade places with it |
| Super + Ctrl + H, J, K, L | Move the pane's edge |
| Super + V, Super + S | Open the next window beside, or below |
| Super + Z | One pane alone |
| Super + F | Full screen |
| Super + I | Swap the window's light and dark |
| Super + 1 to 9 | Go to a session |
| Super + Ctrl + 1 to 9 | Send the window there |
| Super + B | Web page |
| Super + T | `top` |
| Super + M | Messages |
| Super + W | Close |
| Super + Escape | Lock |

## Layout

| Path | What |
|---|---|
| `src/Desktop.tsx` | The desk: sessions, panes, command line, lock. |
| `src/layout.ts` | The tree of panes: splits, moves, arrangements. |
| `src/sessions.ts` | The nine sessions and what is in each. |
| `src/command.ts` | Every command, its keys and its help. |
| `src/look.ts` | The palettes, and the filter that colors apps. |
| `src/top.ts`, `src/useMachine.ts` | What the machine is using, from `/proc`. |
| `src/nightjar.css` | The look. |

What it shares with the other showcase shells is in [the kit](../kit/README.md).
