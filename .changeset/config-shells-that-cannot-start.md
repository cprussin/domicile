---
"@domicile-desktop/builder": patch
"@domicile-desktop/launch": patch
"@domicile-desktop/test-harness-e2e": patch
"domicile": patch
---

- Saving a config module no longer replaces the shell you put on with `domicile dev` or `domicile load-shell`.
- A `domicile.ts` config with settings and no `Shell` starts on manganese, instead of on an error page.
