---
"@domicile-desktop/system-network": patch
"domicile": patch
---

On NetworkManager, `Wifi.connection` and a network's `connected` are set once the network is joined, not while it is being joined.
