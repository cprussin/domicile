# The shell gallery

The shells people can browse and try from Settings and
[domicile-desktop.com](https://domicile-desktop.com). `shells.json` lists them.
The site checks each one against npm and serves the result at
`/v1/shells.json`, which its pages and Settings read.

## Add a shell

1. Publish it to npm from GitHub Actions with `npm publish --provenance`. Its
   `package.json` needs:
   - `"domicile": { "shell": "dist/shell.js" }`, its built module
   - `"domicile": { "permissions": [] }`, [what it uses](/docs/SHELL-PERMISSIONS.md), and
     `sites` for what it uses on one website
   - `license`
2. Add it to `shells.json` in a pull request:

   ```json
   {
     "about": "A dock on the left and a calm view.",
     "layouts": ["floating"],
     "name": "Harbor",
     "package": "harbor-shell",
     "permissions": ["apps", "sound"],
     "read": "2.4.0",
     "repository": "https://github.com/harbor-desktop/harbor-shell"
   }
   ```

   A permission for one website has the website after it, as in
   `"signed-in-pages https://mail.google.com"`.

   `layouts` is any of `floating`, `tiling` and `touch`. Its page's address
   comes from `name`.
3. Run `bun run check:npm` in this folder to see what would show. CI runs it
   too.

A maintainer reads that version, then signs the pull request
([`gallery-shell`](/tools/security-gate/README.md#held-for-a-signature)).

## Pictures

Every shell is shown with the same document, photo and web page open, dark and
light. Once a listing lands, run the `Docs media` workflow with the scene
`shell-gallery` on a branch, and open a pull request with what it commits. It
runs the version in `read`, never a newer one. A shell with no pictures yet
shows a blank one.

## Updates

A new version shows by itself, with no pull request, once it passes the checks:

- npm says GitHub Actions built it from `repository`
- it lists its permissions, and all of them are in the listing's `permissions`
- it has a license, and the module it names

One that fails is held, and the last version that passed stays, unless the 20
newest all fail: then the one in `read` shows. To ask for more, add the
permission to the listing in a pull request, with the version that needs it in
`read`. A maintainer reads that version and signs again.

## Take a shell down

Set `takenDown` to why, in a sentence. The shell leaves the gallery, and those
running it are
[asked whether to stop](/docs/architecture/OWN-SCREEN.md#when-a-shell-is-taken-down).
Leave the rest of the listing in place. This needs no signature.
