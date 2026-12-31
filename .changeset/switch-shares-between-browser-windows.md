---
"@domicile-desktop/engine": minor
"@domicile-desktop/manganese": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/sdk": minor
"domicile": minor
---

`domicile.browser.switchSharing(id, to)` has a page's running share of one browser window show another, and `isShareSwitchable` says whether the page allows it. manganese's "Share this window" uses it for a web page's share too.

- `useSwitchShare` returns `canSwitchTo(window)` in place of `offered`.
