# @domicile-desktop/manganese-portal-dialog-account

The dialog for the Account portal: asks whether to share the user's name and picture with an application.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-account` | `AccountDialog.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
