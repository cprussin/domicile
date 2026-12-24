---
"@domicile-desktop/app-host": patch
"@domicile-desktop/app-settings": patch
---

Settings no longer loads a built shell, such as Manganese's 7 MB bundle, on every change. It took seconds and hundreds of MB.
