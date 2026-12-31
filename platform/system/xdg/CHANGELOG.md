# @domicile-desktop/xdg

## 0.0.1

### Patch Changes

- 564c964: Settings' Profiles and Extensions pages, and every page over a module config, show a change once the desktop has taken it up. Pointer themes in `~/.icons` are listed.
- 35adf61: An app starts in the folder its desktop entry's `Path=` names, so Wine programs and games that keep their files there find them.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 4e1421e: Settings lists the pointer themes in the folders `XCURSOR_PATH` names, which the desktop already drew the pointer from.
