---
"@domicile-desktop/system-network": patch
---

`readInterfaces` and `watchInterfaces` leave out a cellular modem, instead of listing it as a wired port.
