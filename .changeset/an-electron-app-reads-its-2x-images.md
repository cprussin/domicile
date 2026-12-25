---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's `nativeImage` keeps the `scaleFactor` it is given, `createFromPath` reads `icon@2x.png` and its like beside `icon.png`, and `toBitmap` and `toDataURL` give the picture for the scale factor asked for. A tray icon uses the largest. `createFromPath` gives an empty image for a file it can't read, such as an SVG, instead of throwing.
