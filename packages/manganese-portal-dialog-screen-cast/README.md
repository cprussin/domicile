# @domicile-desktop/manganese-portal-dialog-screen-cast

The dialog for the ScreenCast portal: picks the screens, windows or region a screen cast records, and draws the toolbar of the shell's own recording.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-screen-cast` | `ScreenCastDialog.tsx` |
| `@domicile-desktop/manganese-portal-dialog-screen-cast/RecordingToolbar` | `RecordingToolbar.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
