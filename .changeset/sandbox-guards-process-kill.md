---
"domicile": patch
"@domicile-desktop/sandbox": patch
---

The runtime sandbox and the security gate check `process.kill` as `native`: it signals any process the user owns, so a package now needs a grant for it.
