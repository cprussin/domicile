---
"@domicile-desktop/host": patch
"domicile": patch
---

`domicile.files.write` keeps a symlink and the file's permissions, instead of replacing the link with a file others can read.
