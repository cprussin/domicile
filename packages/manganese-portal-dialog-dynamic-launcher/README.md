# @domicile-desktop/manganese-portal-dialog-dynamic-launcher

The dialog for the DynamicLauncher portal: asks whether an application may add a launcher entry, and under what name.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-dynamic-launcher` | `LauncherDialog.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
