---
"@domicile-desktop/manganese-bar": patch
"@domicile-desktop/manganese-notifications": patch
"@domicile-desktop/sdk-component-library": minor
---

A press on the top bar leaves the focus on nothing, once any panel it opened
closes, so the window with the keyboard takes it back. `PopoverReturnsFocus`
says whether the popovers inside give focus back to their triggers.
