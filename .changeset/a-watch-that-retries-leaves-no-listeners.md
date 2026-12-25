---
"@domicile-desktop/sdk": minor
"@domicile-desktop/system-audio": patch
"@domicile-desktop/system-battery": patch
"@domicile-desktop/system-bluetooth": patch
---

`sleep(ms, signal)`, from `@domicile-desktop/sdk/sleep`, waits between tries and leaves nothing behind. The sound, battery and Bluetooth watches kept a listener for every try, so memory slowly grew on a computer without that service.
