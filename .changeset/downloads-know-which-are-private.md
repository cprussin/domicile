---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"@domicile-desktop/sdk-component-library": patch
"@domicile-desktop/manganese-bar-module-downloads": patch
"domicile": patch
---

The desk's download list now says whether each download came from a private page. The downloads panel marks a private download's row `data-domicile-private`, so an agent's screenshot and snapshot leave out its file name and site, as they already do a private window's title.
