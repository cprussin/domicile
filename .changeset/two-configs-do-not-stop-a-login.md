---
"@domicile-desktop/app-host": patch
"@domicile-desktop/builder": patch
"@domicile-desktop/compositor": patch
"@domicile-desktop/config": patch
"@domicile-desktop/launch": patch
---

Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
