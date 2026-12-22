---
"@domicile-desktop/manganese-launcher": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/manganese-browser": minor
"@domicile-desktop/manganese": minor
---

The launcher's `!t` tag lists only the open browser pages that hold the other words, or all of them for none, and only a profile's with its tag. Ctrl+Shift+A in a browser window opens the launcher with it: `BrowserCommand.SearchPages`, which `Stage` reports through `onSearchPages`. The `launcher` command takes the text its box starts with, which `WindowState.launcherLine` holds and `Launcher` takes as `line`.
