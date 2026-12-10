---
"@domicile-desktop/manganese": patch
"@domicile-desktop/manganese-bar-module-workspace-switcher": minor
"@domicile-desktop/manganese-window-management": minor
---

Resting the pointer on a workspace chip opens its card: the workspace's name
and its windows' titles, the rest summed up as "N more". Cards stay closed
while the overview is open. `useWorkspaces()` has `titles` for it, filled from
`titlesByWorkspace`.
