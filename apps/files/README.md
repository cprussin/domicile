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
- Every change but deleting forever can be undone, from its toast or with
  Ctrl+Z, until the window closes.
- Files are cut and copied between its windows only: other apps get their paths
  as text. Dragged ones reach any app
  ([how](/docs/architecture/APP-MODULES.md#dragging-files)).
- A picture dragged from a web page is saved where it is dropped. Its bytes go
  to the service in parts, as each is all in memory at once.
- Of more than 400 files only those around what is in sight are on the page
  (`useInWindow.ts`), and a place slow to load loads again less often.
- Vim-style keys are always on: they are letters that did nothing before, and
  what they change can be undone. They go by the character typed, so they are
  the same on every layout. There are no registers or macros.
- `p` pastes the files last copied in Files, whatever the clipboard holds since.
- Marks are kept in `localStorage`, for every window.
- Search looks in the home, or from the folder shown when it is elsewhere.
- A zip that needs a password isn't unpacked. One item in a zip unpacks as
  itself, and more in a folder with the zip's name.
- Drives come from UDisks (`udisks2`) on the system bus. Without it the sidebar
  has none.
- Files dropped on another drive are copied. Shift moves them.
- Folders pinned to the sidebar are kept in `localStorage`. One renamed or moved
  stays pinned at its old path.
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
| `src/arrange.ts` | Moves, renames, zips and trashes files, each with what undoes it. |
| `src/useArrange.ts` | The same, with toasts and questions. |
| `src/drag.ts`, `src/clip.ts` | Files dragged, and files cut or copied. |
| `src/vim-keys.ts` | The vim-style keys, and what the list of them says. |
| `src/vim-line.ts` | The command line: its commands, ranges, renames and completion. |
| `src/vim-motion.ts`, `src/useVim.ts` | Where a motion goes, and what each key does to the window. |
| `src/search.ts`, `src/useSearch.ts` | What is searched for, and what it finds. |
| `src/pins.ts`, `src/PinItem.tsx` | The folders pinned to the sidebar. |
| `src/drives.ts`, `src/UnlockDialog.tsx` | The drives plugged in, unlocked, mounted and ejected. |
| `icons/` | The app icon and the launcher preview. |

## Build and test

```sh
bun run turbo build:vite --filter @domicile-desktop/app-files
bun run turbo test --filter @domicile-desktop/app-files
```
