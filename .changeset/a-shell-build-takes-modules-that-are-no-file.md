---
"@domicile-desktop/sdk-vite": patch
---

A shell builds when it or a package it uses imports a Node built-in, or a
module a Vite plugin makes up without a `\0` (`~icons/mdi/home`).
