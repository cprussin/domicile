# @domicile-desktop/app-files

The Files app: an app module, `files.js`. See
[APP-MODULES.md](/docs/architecture/APP-MODULES.md).

```sh
domicile open --app .vite/app/files.js
```

- Spawns `domicile-files` ([its package](/platform/system/files)), which reads
  and changes folders, over stdin and stdout.
- Recent is the files changed in the last 30 days loose in the home or in the
  user's folders, such as Documents.
- How files are shown (grid or list, sort, hidden files) is kept for the next
  window.

## Layout

| Path | What |
|---|---|
| `src/index.tsx` | `main(root, host)`, the module's entry. |
| `src/files-service.ts` | The `domicile-files` process, every reply parsed with Zod. |
| `src/usePlace.ts` | What the place shown holds, kept up to date. |
| `src/App.tsx` | The window. |
| `src/Files.tsx` | A place's files, as a grid or a list. |
| `icons/` | The app icon and the launcher preview. |

## Build and test

```sh
bun run turbo build:vite --filter @domicile-desktop/app-files
bun run turbo test --filter @domicile-desktop/app-files
```
