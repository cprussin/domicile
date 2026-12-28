# Files

Every desktop has a Files app. **Files** in the launcher, or `domicile open
domicile://files`, opens it. It is an app module
([APP-MODULES.md](architecture/APP-MODULES.md)).

- Browses folders as a grid or a list, with a preview beside them. Space shows
  the preview large.
- Moves, copies, renames and trashes files, by menu, keys or dragging. Undo
  takes each back, but for deleting forever.
- Drags files into other apps, copies those dragged from them, and saves
  pictures dragged from web pages.
- Makes zips and unpacks them, from the right-click menu.
- Searches names, and what is in text files, Office documents and PDFs.
- Opens your config's `terminal` in a folder, from its right-click menu.
- Keeps folders you pin in the sidebar, in the order you drag them to.
- Mounts USB sticks and other drives, and ejects them. A drive locked with a
  password (LUKS, BitLocker) is unlocked first, and locked again on eject.
- Source and design: [`apps/files`](/apps/files/README.md).

## Vim-style keys

Always on. `?` lists them all, and stopping partway through one, such as `g`,
shows how it can go on.

| Keys | Does |
|---|---|
| `h` `j` `k` `l`, `gg`, `G`, `H` `M` `L`, Ctrl+D, Ctrl+U, `fa` | Move, with counts: `5j`, `12G` |
| `v`, `t` | Pick a range, or files one by one |
| `yy`, `dd`, `y` or `d` and a motion, `p` | Copy, cut and paste: `3dd`, `yG` |
| `D`, `r`, `a`, `A`, `I`, `cc` | Move to the trash, and rename |
| `u`, Ctrl+R, `.` | Undo, redo, do it again |
| `/`, `n`, `N` | Find in this folder. Ctrl+F searches everywhere |
| `ma`, `'a` | Mark a folder and go back to it, in any window |
| `-`, `gh`, `gd`, `gt`, Ctrl+O, Ctrl+I | Go to the parent, Home, Downloads, Trash, back, forward |
| `zh`, `zv`, `zp`, `sn` `sm` `ss` `sk` | Hidden files, grid or list, preview, sort |
| `:` | The command line. Tab completes, and Up goes back through it |

Commands take a range, as in vim, or what is picked:

- `:%s/IMG_(\d+)/Alps \1/` renames every file that matches. The pattern is a
  JavaScript regular expression, and one Undo takes all of it back.
- `:cd ~/Pictures`, `:mkdir Alps`, `:2,5mv Alps`, `:pick *.jpg`, `:trash`,
  `:sort newest`, `:set hidden`, `:zip`, `:terminal`, `:q`.

## Folders other apps open

- `domicile open <folder>`, `xdg-open` and an app's "Show in folder" open
  Files, unless your `mimeapps.list` names another app for `inode/directory`.
- "Show in folder" picks the file. Apps ask over D-Bus
  (`org.freedesktop.FileManager1`), and scripts with `domicile open --in-folder
  <file>`. A desk that starts with another app for folders leaves the D-Bus
  name to it.
- `domicile open --app <folder>` always opens Files.

## What it needs

| For | Service |
|---|---|
| Drives in the sidebar | UDisks (`udisks2`) on the system bus. Domicile's packages recommend it, and its NixOS module turns it on. |

## How it works

```
Files page ─ spawn, stdio ─▶ domicile-files ─▶ folders, trash, thumbnails
(app module) └ system bus ─▶ UDisks ─▶ drives
```

- Each message is a 4-byte little-endian length and UTF-8 JSON. Protocol:
  `platform/system/files/wire/files.schema.json`.
- The trash is freedesktop's: `$XDG_DATA_HOME/Trash`, and `.Trash-<uid>` at the
  top of each other drive. Other file managers share it.
- Thumbnails are freedesktop's too, in `$XDG_CACHE_HOME/thumbnails`.
- A zip unpacks out of sight, then appears beside it. Items that would land
  outside that folder are refused, as are links that lead out of it and items
  in one of its links.
- What is being copied, zipped or unpacked is hidden as `.domicile-files-…`
  until it is whole. What an unplugged drive kept of one is deleted by the next
  copy to that folder.
- A folder with a drive in it that doesn't answer opens anyway, with that drive's
  details left out.
- Search reads the first 4 MB of each text file, and the first 16 MB of XML in
  each Word, Excel, PowerPoint or OpenDocument file. It stops at 2,000 results.
- A PDF of up to 128 MB is searched by a process of its own, which the kernel
  ends after 10 seconds of work or 1 GB of memory. Ones with a password are
  passed over.
