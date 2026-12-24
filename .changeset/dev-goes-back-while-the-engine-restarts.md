---
"domicile": patch
"@domicile-desktop/launch": patch
"@domicile-desktop/control": patch
"@domicile-desktop/compositor": patch
---

Ctrl-C in `domicile dev` while the engine restarts waits for it, and goes back to the shell it replaced. The password prompt on a console checks with the config the lock screen used, whatever the file says since. `--help` after a value shows help in `trace`, `screenshot --fit` and `open`. A config with a syntax mistake is named when `domicile` starts with no shell given.
