---
"@domicile-desktop/manganese-browser": major
"@domicile-desktop/manganese-window-management": minor
---

A browser window's page menu offers Pick elements beside Inspect, except in a private window: `manganese-browser/PickMode` outlines the element under the pointer, read with `domicile.browser.elementAt`, keeps a numbered list of clicked elements and a note, and Copy puts them on the clipboard as text, with the page's address stripped of its query and fragment. `pageMenuFor` takes `canPick` and `PageMenuWindow` takes `pick`.
