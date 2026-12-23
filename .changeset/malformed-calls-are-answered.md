---
"@domicile-desktop/compositor": patch
"@domicile-desktop/host": patch
"@domicile-desktop/launch": patch
---

A system call the compositor can't read fails `InvalidInput` with why, where it
never settled. Claiming links of a scheme that `domicile open` opens itself
fails, where it heard nothing.
