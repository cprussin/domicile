---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk-vite": patch
"@domicile-desktop/builder": patch
"domicile": minor
---

A shell's error names the line its author wrote, in `domicile logs` and in `domicile load-shell`'s answer, when the build has a source map. A misspelled import of a `@domicile-desktop` package says it doesn't exist and which file has it, where Vite advised `build.rolldownOptions.external`.
