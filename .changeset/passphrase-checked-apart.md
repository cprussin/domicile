---
"@domicile-desktop/compositor": patch
"domicile": patch
---

The compositor checks a passphrase in a process of its own, so a PAM module that crashes ends the check and not the desktop.
