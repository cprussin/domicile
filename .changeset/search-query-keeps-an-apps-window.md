---
"@domicile-desktop/engine": patch
"domicile": patch
---

An extension's `search.query` is refused in an app module's window, as `tabs.update` is, instead of taking the window away from its app. It also searches in a new tab.
