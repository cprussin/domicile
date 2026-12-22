---
"domicile": patch
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-react": patch
"@domicile-desktop/system-network": patch
---

The icon theme, windows' and menus' icons and Miracast TVs are read again when the desktop unlocks. A page loaded while locked kept `hicolor` icons and listed no TVs until a reload, and a TV list that changed while locked stayed empty.

`watchAcrossLocks` is in `@domicile-desktop/sdk/desktop/session`; `@domicile-desktop/system-network/across-locks` still exports it. `followIconTheme` and `miracastCast` also take the desktop's `session`.
