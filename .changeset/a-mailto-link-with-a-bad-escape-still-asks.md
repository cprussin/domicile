---
"@domicile-desktop/manganese-notifications": patch
---

Clicking a `mailto:` link with a broken percent escape, such as
`mailto:100%@example.com`, asks which address to write from, instead of
replacing the desktop with an error.
