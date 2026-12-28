# @domicile-desktop/create-shell

Starts a Domicile shell: a small desktop you can build, run and publish.

```sh
bun create @domicile-desktop/shell my-desktop
cd my-desktop
bun install
bun run build
domicile .
```

- `--no-react` writes it without React.
- It writes only to a new or empty directory.
- [SHELL-PACKAGING.md](/docs/SHELL-PACKAGING.md#bundling) explains each file.
  The project is in `src/project.ts`, and a test keeps the page the same.

## Test

```sh
bun run turbo test:unit --filter=@domicile-desktop/create-shell
```
