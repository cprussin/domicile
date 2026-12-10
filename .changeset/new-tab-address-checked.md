---
"@domicile-desktop/manganese": patch
---

`shell_options.newTab.address` must be a URL with an `http:`, `https:`,
`file:` or `about:` scheme. With any other, "+" opens the launcher and the
shell reports `shell_options.newTab.address` to the console, as it does for a
refused option.
