---
"@domicile-desktop/manganese": patch
"@domicile-desktop/manganese-bar-module-bluetooth": patch
"@domicile-desktop/manganese-bar-module-network": patch
"@domicile-desktop/system-network": patch
---

- The Wi-Fi sign-in page opens when you rejoin a network while the desktop is locked, with NetworkManager.
- A network that blocks the sign-in check, as some offices' do, no longer opens a sign-in page each time you join it.
- The Wi-Fi panel loads while you're connected through iwd with a Wi-Fi card that doesn't report its speed.
- A phone sharing its connection over USB shows as connected, instead of "No cable".
- A Bluetooth device you're pairing appears once in the Bluetooth panel, instead of under both Connected and Nearby.
