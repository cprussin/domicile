# @domicile-desktop/own-screen

The pages Domicile draws above the shell and every window: its own screen, which
asks what a shell may do, and the card over a shell the user is trying. [OWN-SCREEN.md](/docs/architecture/OWN-SCREEN.md) has the
design and what the page and the engine say to each other.

- `question.ts` reads the question, `browser.ts` answers it.
- `FirstUse.tsx` asks about a shell that has not run before, `OneMore.tsx` about
  something a running shell wants.
- `AppAsks.tsx`, `AgentAsks.tsx`, `ShareAsks.tsx` and `FileAsks.tsx` ask for an application,
  and `SiteAsks.tsx`, `SiteFileAsks.tsx`, `DeviceAsks.tsx`, `LinkAsks.tsx`, `SignInAsks.tsx`, `IdentityAsks.tsx` and `PromptAsks.tsx` for a website.
- `FolderAsks.tsx` asks for a folder a shell may read.
- `browser-folders.ts` has the browser look in the user's folders for
  `FileAsks.tsx`, `FolderAsks.tsx` and `SiteFileAsks.tsx`, which draw the component library's `FilePicker`.
- `trial.html` is the card: `TrialCard.tsx` keeps the shell, goes back or asks
  for a change to it
  ([TRYING-A-SHELL.md](/docs/architecture/TRYING-A-SHELL.md#the-card)).
- The words, icons and switches are `ShellPermissionRow` in the
  [component library](/platform/sdk/component-library/README.md), which Settings
  draws too.

`bun run build:vite` builds it into `.vite/page`. `domicile` finds it in
`libexec/domicile/own-screen`, or where `DOMICILE_OWN_SCREEN` says.

Tests: `bun run test:unit`.
