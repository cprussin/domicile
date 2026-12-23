---
"@domicile-desktop/manganese-window-management": patch
---

Changing a window while it is dragged no longer breaks the desktop:

- Floating or tiling a window while dragging or resizing it no longer replaces the desktop with an error.
- Switching workspace while dragging a tiled window no longer leaves every window ignoring clicks.
- Dropping on a tab group that collapsed, or a monitor unplugged, since the pointer last moved does nothing, rather than replacing the desktop with an error.
