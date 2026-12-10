---
"@domicile-desktop/manganese": minor
"@domicile-desktop/manganese-window-management": minor
---

A tab strip's "+" can open a page instead of the launcher:
`shell_options.newTab.opens` is `launcher` (the default), `blank page` or
`address`, with the address in `newTab.address`. The page opens as a tab beside
the strip's open one, privately over a private window.
`WindowAction.NewTabPressed` takes the page to open, and `newTabIsPrivate` says
whether it opens privately.
