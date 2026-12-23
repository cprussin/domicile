---
"@domicile-desktop/system-battery": patch
"@domicile-desktop/system-bluetooth": patch
---

`useBattery` and `watchBluetooth` try again while UPower or the system bus isn't there, so both appear once it starts. They stayed missing until the shell reloaded.
