---
"@domicile-desktop/manganese": patch
"@domicile-desktop/manganese-bar": patch
"@domicile-desktop/manganese-portal-dialog": patch
"@domicile-desktop/manganese-bar-module-tray": patch
"@domicile-desktop/sdk-component-library": patch
---

- A right or middle click on the top bar, a tray icon's menu and a drag in the
  tray leave the keyboard with the window that had it. `PopoverReturnsFocus`
  holds for `ContextMenu` too.
- An app's file dialog leaves the other monitors usable. `useDialogPin` lets a
  dialog that is not a `ModalDialog` follow its `PinnedDialog`.
- Dragging an area to share on another monitor keeps the keyboard with the
  picker.
