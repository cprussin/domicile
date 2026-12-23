---
"@domicile-desktop/engine": patch
"@domicile-desktop/compositor": patch
"domicile": patch
---

A native window's keys carry the modifiers held and Caps Lock as the page saw them, so one pressed before the window had the keyboard still counts. A key typed after the page moves the keyboard twice goes to the last window it asked for.
