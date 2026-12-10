---
"@domicile-desktop/manganese-browser": minor
"@domicile-desktop/manganese-window-management": minor
---

Ctrl+L and Alt+D give a browser window's address field the keyboard with its text selected, as in Chrome, and Escape there puts the address back and gives the keyboard to the page. `BrowserCommand.FocusAddress` is the command, and `BROWSER_KEYS` keeps both keys from extensions. `AddressBar` takes `onLeave` and a `ref` to its field.
