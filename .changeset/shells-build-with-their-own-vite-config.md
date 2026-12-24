---
"@domicile-desktop/builder": patch
---

`domicile` builds a project whose `vite.config` uses `shellBuild`, and a shell
that has both a path alias and `options`. An edit to a file reached by an alias,
an `import.meta.glob` or a `.vue` or `.svelte` file builds the shell again.
