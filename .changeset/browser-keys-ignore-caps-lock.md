---
"@domicile-desktop/manganese-browser": patch
---

`browserCommandFor` matches a letter in either case and reads Shift from
`shiftKey`, so Ctrl+Shift+I, Ctrl+Shift+P, Ctrl+L and Alt+D work with Caps
Lock on. Ctrl+Shift+L still matches nothing.
