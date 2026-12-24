---
"@domicile-desktop/engine": patch
"domicile": patch
---

`getUserMedia()` with `chromeMediaSource: "desktop"` opens the screen picker only for an Electron app, or for a source the user picked through an extension, as in Chrome. `getDisplayMedia()` is unchanged.
