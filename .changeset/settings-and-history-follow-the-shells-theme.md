---
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-component-library": minor
"@domicile-desktop/app-settings": minor
"@domicile-desktop/app-history": minor
"domicile": minor
---

Settings and History follow the token overrides in the config's
`shell_options.theme`, live. The compositor serves them to apps as
`com.domicile_desktop.appearance`'s `theme-overrides` in its Settings portal.
An app module applies them with `followPortalTheme` from
`@domicile-desktop/sdk-component-library/portal-theme`, or reads them with
`watchPortalTheme` from `@domicile-desktop/sdk/portal-theme`.
