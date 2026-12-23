# @domicile-desktop/own-screen

The page on Domicile's own screen: it asks what a shell may do, above the shell
and every window. [OWN-SCREEN.md](/docs/architecture/OWN-SCREEN.md) has the
design and what the page and the engine say to each other.

- `question.ts` reads the question, `browser.ts` answers it.
- `FirstUse.tsx` asks about a shell that has not run before, `OneMore.tsx` about
  something a running shell wants.
- `AppAsks.tsx`, `AgentAsks.tsx`, `ShareAsks.tsx` and `FileAsks.tsx` ask for an application,
  and `SiteAsks.tsx`, `SiteFileAsks.tsx`, `DeviceAsks.tsx`, `LinkAsks.tsx`, `SignInAsks.tsx`, `IdentityAsks.tsx` and `PromptAsks.tsx` for a website.
- `FolderAsks.tsx` asks for a folder a shell may read.
- `browser-folders.ts` has the browser look in the user's folders for
  `FileAsks.tsx`, `FolderAsks.tsx` and `SiteFileAsks.tsx`, which draw the component library's `FilePicker`.
- The words, icons and switches are `ShellPermissionRow` in the
  [component library](/platform/sdk/component-library/README.md), which Settings
  draws too.

`bun run build:vite` builds it into `.vite/page`. `domicile` finds it in
`libexec/domicile/own-screen`, or where `DOMICILE_OWN_SCREEN` says.

Tests: `bun run test:unit`.
