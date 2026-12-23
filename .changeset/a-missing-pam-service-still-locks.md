---
"@domicile-desktop/sdk": patch
"domicile": patch
---

- A `lock.pam_service` this computer lacks no longer stops the desktop from locking: the `domicile` service is used.
- A locked desktop switches only between the config file's keymaps, and an edit of them waits until it is unlocked.
