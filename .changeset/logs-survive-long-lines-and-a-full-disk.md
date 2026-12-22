---
"@domicile-desktop/launch": patch
"domicile": patch
---

`domicile export-logs` works when a journal line is over 4096 bytes. A desktop whose log file is on a full disk keeps logging once there is room again.
