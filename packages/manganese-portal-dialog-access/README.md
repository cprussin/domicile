# @domicile-desktop/manganese-portal-dialog-access

The dialog for the Access portal: asks whether an application may use a device or permission, such as the camera.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-access` | `AccessDialog.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
