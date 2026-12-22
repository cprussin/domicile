---
"@domicile-desktop/system-network": patch
"@domicile-desktop/manganese-bar-module-network": patch
"domicile": patch
---

The Wi-Fi panel keeps a password being typed when the network's strongest access point changes, or when an access point, saved network or address goes away while it is read. Each `WifiNetwork` has an `id` that stays the same while it is in range.
