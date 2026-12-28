---
"@domicile-desktop/engine": patch
"domicile": patch
---

What a page asks before its new window is drawn, such as a sign-in or a dialog, waits for the window's first `<webview>` and reaches the shell. It was answered no at once. Closing a window that was never drawn answers no.
