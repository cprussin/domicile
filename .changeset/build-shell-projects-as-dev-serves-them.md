---
"@domicile-desktop/builder": patch
---

Build a shell whose entry is in a subdirectory, such as `src/`, from its project's root, as `domicile dev` serves it: `/src/…` and `/public` paths and `.env` files work. A change to `.env`, `tsconfig.json` or a tool's config now rebuilds the shell.
