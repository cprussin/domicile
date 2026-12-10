---
"@domicile-desktop/manganese-window-management": minor
---

`address-bar toggle|show|hide` shows or hides a browser window's address bar
on the same page, and runs on a named window with `--window`. `addressBar(change)`
builds it. A window whose bar is hidden shows a read-only address once its page
leaves the origin the bar was hidden at, as an app window does. A browser
window's record has `barHiddenAt`, the address its bar was hidden at.
