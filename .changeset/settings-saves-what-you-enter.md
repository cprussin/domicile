---
"@domicile-desktop/app-settings": patch
---

- A startup command keeps a backslash in double quotes that escapes nothing, as a shell does.
- A color is saved as its picker closes, not once the focus leaves it.
- Changing a setting leaves the config file's keys in order.
