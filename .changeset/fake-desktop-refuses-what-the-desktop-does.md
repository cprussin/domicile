---
"@domicile-desktop/sdk": patch
---

`FakeDesktop` throws on an event the desktop doesn't have, opens a browser
window with an empty profile in the default one, and ends a share on
`browser.stopSharing`, as the desktop does.
