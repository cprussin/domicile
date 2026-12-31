# @domicile-desktop/manganese-inbox-google-messages

## 0.2.1

### Patch Changes

- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- Updated dependencies [6a51ea9]
- Updated dependencies [8530c04]
- Updated dependencies [71aa7cc]
- Updated dependencies [59fc4d9]
- Updated dependencies [e33f628]
- Updated dependencies [6dd0c95]
- Updated dependencies [a404ca8]
- Updated dependencies [ab01163]
- Updated dependencies [2285afe]
- Updated dependencies [aef2cec]
- Updated dependencies [1521970]
- Updated dependencies [bf4e447]
- Updated dependencies [0ba7b37]
- Updated dependencies [d529513]
- Updated dependencies [b9abd20]
- Updated dependencies [56c09d7]
- Updated dependencies [27db304]
- Updated dependencies [2ac436e]
- Updated dependencies [c375437]
- Updated dependencies [b2984a2]
- Updated dependencies [0966517]
- Updated dependencies [4c5811c]
- Updated dependencies [77ad5ec]
  - @domicile-desktop/manganese-notifications@3.0.0
  - @domicile-desktop/manganese-bar-module-google-messages@1.1.0

## 0.2.0

### Minor Changes

- befeb71: Gmail and Messages inboxes, the Gmail bar module and launcher bookmarks take a `profile`, the browser profile they open in, so two Gmail accounts can live in two profiles. A site's app window is now in a browser profile, its site's by default, and `domicile open --app --profile <id>`, `browser.openApp(url, { profile })` and `browser.fetch(url, { profile })` pick one.

### Patch Changes

- Updated dependencies [befeb71]
- Updated dependencies [3e08ff0]
- Updated dependencies [3600d3b]
- Updated dependencies [f268f2d]
  - @domicile-desktop/manganese-notifications@2.1.0
  - @domicile-desktop/manganese-bar-module-google-messages@1.0.3

## 0.1.2

### Patch Changes

- Updated dependencies [bc45b4c]
- Updated dependencies [d69b2f4]
- Updated dependencies [50318b4]
  - @domicile-desktop/manganese-notifications@2.0.0
  - @domicile-desktop/manganese-bar-module-google-messages@1.0.2

## 0.1.1

### Patch Changes

- @domicile-desktop/manganese-bar-module-google-messages@1.0.1
  - @domicile-desktop/manganese-notifications@1.1.1

## 0.1.0

### Minor Changes

- a113605: Inboxes open as app windows instead of a page in the notifications drawer. Messages is one window that keeps running in the background: closing it hides it. Each Gmail account has one window, reused by its inbox row, its bar counter and its new-mail notifications. `Inbox.Page` is replaced by `Inbox.Window`, and an inbox's `launcherName` adds a launcher entry that opens its window.
- be59aae: Inboxes in the notification drawer: `runManganese({ inboxes })` lists inboxes above the notifications, and their unread conversations count toward the bell. An inbox is plain data (`Inbox.Watched` or `Inbox.Page`, from `@domicile-desktop/manganese-notifications/inbox`). New packages `@domicile-desktop/manganese-inbox-gmail` (`gmailInbox`) and `@domicile-desktop/manganese-inbox-google-messages` (`messagesInbox`, which opens in the drawer, widened, with a back button). The Gmail and Google Messages bar items stay, and export what the inboxes share. `SlideOver` gains `keepMounted`, `onBack` and `wide`.

### Patch Changes

- d4b9da4: The bell counts an inbox's new mail or texts once: its own notifications stay out of the count, since its unread conversations already add to it. Every inbox names the sender its notifications arrive under, `notifiesAs`, and `useNotifications` takes the senders to leave out.
- Updated dependencies [a3c11aa]
- Updated dependencies [77fd631]
- Updated dependencies [c99bfef]
- Updated dependencies [d961736]
- Updated dependencies [c429bd5]
- Updated dependencies [f71cc09]
- Updated dependencies [3f7e261]
- Updated dependencies [b49fa3a]
- Updated dependencies [9f441cd]
- Updated dependencies [2b1b80f]
- Updated dependencies [4856cc9]
- Updated dependencies [35b8470]
- Updated dependencies [7a29c8f]
- Updated dependencies [a113605]
- Updated dependencies [f6f6e5b]
- Updated dependencies [d4b9da4]
- Updated dependencies [4967b5d]
- Updated dependencies [be59aae]
- Updated dependencies [5bdc699]
- Updated dependencies [0aa24da]
- Updated dependencies [cd83e49]
- Updated dependencies [40d7378]
- Updated dependencies [cbaa64e]
- Updated dependencies [1fcf33a]
- Updated dependencies [4ee2c21]
- Updated dependencies [3146073]
- Updated dependencies [e83ec4a]
- Updated dependencies [7a786a4]
- Updated dependencies [c15ba93]
- Updated dependencies [9664607]
- Updated dependencies [1971d87]
- Updated dependencies [5d2376e]
- Updated dependencies [44f23d6]
  - @domicile-desktop/manganese-notifications@1.1.0
  - @domicile-desktop/manganese-bar-module-google-messages@1.0.0
