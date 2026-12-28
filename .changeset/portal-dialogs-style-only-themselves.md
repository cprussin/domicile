---
"@domicile-desktop/sdk-component-library": minor
"@domicile-desktop/manganese-portal-dialog": patch
"@domicile-desktop/manganese-portal-dialog-screen-cast": patch
"@domicile-desktop/manganese-portal-dialogs": patch
---

`<PortalDialogs />` styles only its dialogs, where its stylesheet reset the shell's whole page. The component library's prebuilt stylesheet reaches popups, dialogs and what is in a `Provider`; a shell that uses its other components without one adds a `Provider`.
