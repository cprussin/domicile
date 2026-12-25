---
"@domicile-desktop/compositor": patch
"domicile": patch
---

A print job's page ranges go to CUPS in order and joined where they share a page, as IPP requires. CUPS refused a job for pages typed as `5, 1-3`.
