---
"@domicile-desktop/sdk": minor
"@domicile-desktop/system-battery": patch
"@domicile-desktop/system-backlight": patch
"@domicile-desktop/system-bluetooth": patch
"@domicile-desktop/system-network": patch
"domicile": patch
---

Bluetooth and the network no longer show what a service that crashed last said, and are read again, with the battery and the light sensor, once it is back. Wi-Fi shows once NetworkManager or iwd starts, however late. `matchService` hears a D-Bus service's signals, and it stopping and starting.
