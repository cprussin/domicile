# @domicile-desktop/manganese-portal-dialog-screenshot

The dialog for the Screenshot portal: picks what a screenshot captures, and picks a color from the screen.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-screenshot` | `ScreenshotDialog.tsx` |
| `@domicile-desktop/manganese-portal-dialog-screenshot/PickColorDialog` | `PickColorDialog.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
