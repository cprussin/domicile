---
"@domicile-desktop/system-apps": patch
"@domicile-desktop/manganese": patch
---

`findBookmarks` matches a bookmark by its name and its URL's host and path. A query such as `@prussin.net` no longer finds `https://calendar.google.com?authuser=connor@prussin.net`.
