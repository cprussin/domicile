# @domicile-desktop/app-scanner

The Scanner app: an app module, `scanner.js`. See
[SCANNING.md](/docs/SCANNING.md) and
[APP-MODULES.md](/docs/architecture/APP-MODULES.md).

```sh
domicile open --app .vite/app/scanner.js
```

- Three layouts: choose a scanner, ready to scan, arrange and save.
- Common options are in sight; the rest are in folds and under **Advanced**,
  down to the driver's own. "Find an option" searches them all, by SANE's names
  too.
- Every option a driver reports can be set. A new one needs no change here: it
  shows under **Advanced**.

## Layout

| Path | What |
|---|---|
| `src/index.tsx` | `main(root, host)`, the module's entry. |
| `src/scanner-service.ts` | The `domicile-scanner` process, every reply parsed with Zod. |
| `src/desk.ts` | Mail, other apps, programs, the clipboard and printing. |
| `src/ChooseScanner.tsx` | No scanner, or several. |
| `src/ScanView.tsx` | Ready to scan: presets, the glass, the options. |
| `src/ArrangeView.tsx` | Pages, documents and saving. |
| `src/documents.ts` | Arranging, as functions from documents to documents. |
| `src/store.ts` | What the app remembers. |
| `icons/` | The app icon and the launcher preview. |

## Build and test

```sh
bun run turbo build:vite --filter @domicile-desktop/app-scanner
bun run turbo test --filter @domicile-desktop/app-scanner
```

Without a scanner, SANE's `test` driver stands in: a directory with a
`dll.conf` that says `test`, named by `SANE_CONFIG_DIR`.
