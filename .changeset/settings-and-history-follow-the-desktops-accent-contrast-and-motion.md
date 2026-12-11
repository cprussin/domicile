---
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-component-library": minor
"@domicile-desktop/app-settings": patch
"@domicile-desktop/app-history": patch
---

Settings and History follow the config's accent color, contrast and reduced motion, live, reading them from the compositor's Settings portal backend, which serves the same `org.freedesktop.appearance` keys GTK, Qt and Electron read through the portal. `watchPortalAppearance` in `@domicile-desktop/sdk/portal-appearance` reads and follows them, and `followPortalAppearance` in `@domicile-desktop/sdk-component-library/portal-appearance` applies them to an app module's page.
