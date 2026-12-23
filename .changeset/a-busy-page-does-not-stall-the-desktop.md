---
"@domicile-desktop/host": patch
"@domicile-desktop/compositor": patch
"domicile": patch
---

The desktop no longer freezes behind a page that is slow to read, or that itself waits on the desktop, when an app holds off idle, the keyboard layout changes or the on-screen keyboard's text field does. The thread that writes to pages now tells them.
