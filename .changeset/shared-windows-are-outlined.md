---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"@domicile-desktop/manganese": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/manganese-bar-module-sharing": minor
"@domicile-desktop/manganese-bar-module-workspace-switcher": minor
"domicile": minor
---

A window shared on a call has a red outline and a "Shared" tag whose **Stop** ends the share. Its tab and its workspace in the bar are marked while it is out of sight, and the bar's sharing pill lists browser windows web pages share. The tag on a window an agent uses has **Take over** and **Stop**.

- `BrowserWindow.isShared` and `browser.stopSharing(id)` list and end a page's share of a browser window.
- `WorkspacesContext` takes `shared`, from `useSharedWorkspaces`.
