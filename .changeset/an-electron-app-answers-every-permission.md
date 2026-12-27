---
"domicile": patch
---

An Electron app's permission request handler now hears every request its pages
make, and links they open in other programs. As in Electron, an app without a
handler gives its pages what they ask for, but `getDisplayMedia()` needs a
display media handler. An app's answers no longer apply to the same site in your
browser windows.
