---
"@domicile-desktop/engine": minor
"domicile": minor
---

The engine reads a scriptlet's `permission` from the `browser.scriptlet_resources` file and runs one that needs a trusted list only for rules from uBlock Origin's own lists, those at `https://ublockorigin.github.io/uAssets/filters/`. Other lists and `browser.block_rules` never run one. The default resources file holds none yet.
