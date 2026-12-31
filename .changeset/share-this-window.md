---
"@domicile-desktop/manganese": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/sdk-component-library": minor
---

While an application shares a window, the window the user is in has a "Share this window" button on its top edge, which moves the share to it. A notice says who sees what now, with "Switch back".

- `Stage` takes `shareOffered` and `onShare`, from `useSwitchShare`, whose notices `ShareNotices` draws.
- A `TextToaster` toast whose `data` has an `action` has a button.
