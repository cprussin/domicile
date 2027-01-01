---
"@domicile-desktop/sdk": patch
---

An option the config sets that the shell doesn't declare is logged as a warning, not an error, as when you try another shell with `domicile load-shell`. `readOptions` lists such keys in `unknown`, apart from the values it refused in `dropped`, and `watchShellOptions` passes `report` the level of each line.
