# @domicile-desktop/manganese-portal-dialog-wallpaper

The dialog for the Wallpaper portal: asks whether an application may set the wallpaper, with a preview.

## Exports

| Import | Module |
|---|---|
| `@domicile-desktop/manganese-portal-dialog-wallpaper` | `WallpaperDialog.tsx` |

Mounted by [`PortalDialogs`](../manganese-portal-dialogs/README.md), which routes each
request to its dialog. A shell can render one itself; a shell that runs Panda
includes this package's `src` in its config. See [PORTALS.md](/docs/PORTALS.md).

`PortalDialogs`' tests in
[`@domicile-desktop/manganese-portal-dialogs`](../manganese-portal-dialogs/README.md) cover it.
