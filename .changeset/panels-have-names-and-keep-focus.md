---
"@domicile-desktop/sdk-component-library": patch
"@domicile-desktop/manganese-notifications": patch
"@domicile-desktop/manganese-quick-settings": patch
"@domicile-desktop/manganese-window-management": patch
"@domicile-desktop/manganese-bar-module-agents": patch
"@domicile-desktop/manganese-bar-module-brightness": patch
"@domicile-desktop/manganese-bar-module-downloads": patch
"@domicile-desktop/manganese-bar-module-google-messages": patch
"@domicile-desktop/manganese-bar-module-keymap": patch
"@domicile-desktop/manganese-bar-module-sharing": patch
---

Accessibility fixes. A `Popover` is named by its `title`, its new `label` or its first `Panel`'s heading, and `PanelHeader` no longer takes `titleId`. `Drilldown` moves focus into the detail it opens and back out. Level meters are named, `TabRail`'s tabs and a notification's summary show keyboard focus, and Shift+Tab leaves the file picker's box. Title bars are groups named after their window, and the buttons on downloads and notifications say which one they act on.
