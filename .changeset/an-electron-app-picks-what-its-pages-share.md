---
"domicile": patch
---

An Electron app's `setDisplayMediaRequestHandler` now decides what a page's
`getDisplayMedia()` shares: one of the app's windows, what the user picks in the
desktop's picker, or nothing. It was never asked.
