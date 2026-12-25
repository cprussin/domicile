# Where the SDK falls short

Found while building the showcase shells. Nothing stopped a shell: all three
run on the shipped engine with published packages. Most of the work was in
[the kit](kit/README.md), which every shell author would have to write again.

## Biggest: no layer between the SDK and manganese

About half of a complete shell is the same whatever it looks like, and the SDK
has no version of it without a look. The kit supplies:

- One list of windows from two (`<app>` and `<webview>`), in the order opened.
- Which window has the keyboard, and which gets it when one closes.
- Popups, and telling the compositor where each window is.
- Every question a page asks: one event each for dialogs, permissions,
  devices, sign-in, pickers, prompts and app links.
- A browser window's keys, menu, zoom and failure pages.
- How long a notification stays up.

**Fix:** publish the kit, or its like, as an `sdk-headless` package.

## Missing

- **No event says the running windows have all been listed.** After a reload a
  shell can't tell a running window from a new one. `focuschange` usually
  marks it, but never fires on an empty desk. The kit waits a second.
- **No reading of the machine's load.** Nightjar's `top` parses `/proc`.
- **An app's window names an opener only when it is a dialog,** so Atlas draws
  trails between pages, not from an app to what it opened.
- **Super + scroll can't be bound,** so Atlas zooms from the keyboard.
- **No React hook for light and dark** in `sdk-react`.

## In the wrong place

- The hooks a browser window needs are in `manganese-browser` and
  `manganese-page-requests`. A shell that wants none of manganese's look still
  depends on them.
- `useFindResult` and the wording of page failures aren't exported at all.
- Displays have two shapes: `{ x, y, width, height }` in `sdk-react`,
  `{ position, size }` in the component library's `DisplayProvider`.

## Hard to restyle

- The portal dialogs' color variables have generated names. A shell without
  Panda CSS can't recolor them; the kit runs Panda only for that.
- The page question components carry manganese's look and need Panda CSS.

## Without a GPU

- CSS shader effects and SVG filters aren't drawn. Stipple's dots and
  Nightjar's tint are built from blends and plain CSS filters instead, which
  work everywhere.

## In tests

- `FakeDesktop.press` ignores a chord that isn't spelled its way
  (`Meta+Shift+l` for `Shift+Meta+l`), so a test fails with no reason given.
- On a fake desktop in a plain browser, an `<app>` or `<webview>` has none of
  its properties. The website fills them in by hand (`stand-ins.ts`).
