---
"@domicile-desktop/system-backlight": patch
"domicile": patch
---

Automatic brightness stops easing when the room's light returns, instead of going on to a level the room has left. It works again after iio-sensor-proxy restarts, and holds no memory for each light reading.
