---
"@domicile-desktop/app-host": minor
"@domicile-desktop/app-host-client": minor
"@domicile-desktop/app-settings": minor
"@domicile-desktop/control": minor
"@domicile-desktop/engine": minor
"@domicile-desktop/launch": minor
"domicile": minor
---

Settings lists Chromium's flags, with a search, and changes the ones that are
safe to change here. A locked flag says why, and the engine refuses to set it.

- **Restart browser** restarts only the engine, so apps stay open.
- An engine that keeps failing with flags chosen starts without them.
- The control socket takes `engine_flags`, `set_engine_flag`,
  `reset_engine_flags` and `restart_engine`.
