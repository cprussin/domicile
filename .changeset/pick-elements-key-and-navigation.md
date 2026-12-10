---
"@domicile-desktop/manganese-browser": major
"@domicile-desktop/manganese-window-management": minor
---

`BrowserCommand` gains `Pick`, bound to Ctrl+Shift+C and kept from extensions in `BROWSER_KEYS`, and the page menu's Pick elements names that chord. A browser window starts its pick mode on it, and leaves the mode, dropping its picks and note, when the page's address changes. Major for the browser package because a consumer's exhaustive `switch` over `BrowserCommand` needs the new case.
