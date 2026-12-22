---
"@domicile-desktop/test-ci-workflows": patch
---

The publishing check fails when a published package lacks a file it exports, as `@domicile-desktop/system-media` lacked its `dist/`.
