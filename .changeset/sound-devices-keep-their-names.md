---
"@domicile-desktop/system-audio": patch
---

A device, port, card or stream whose name has a character past ASCII, such as "Kopfhörer" or a song's title, keeps it. `pactl` writes "(null)" for one in its JSON, so its name is read from `pactl list`.
