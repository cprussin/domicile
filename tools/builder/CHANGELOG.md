# @domicile-desktop/builder

## 0.2.1

### Patch Changes

- 8084ae9: A shell with a `postcss.config` an installed Domicile refuses says to move it to `css.postcss` in a `vite.config`.
- b948428: The error screen of a shell that doesn't build shows plain text, also when Domicile was started from a terminal.
- a2bf607: `domicile dev` keeps updating a page left open past 30 seconds, after an edit
  to its `.env`, and once an edit that broke its entry is fixed. A built shell finds
  the images and fonts its CSS names, loads modules with their own CSS late, and
  has a source map with the right lines. The builder takes packages from every
  dependency group, follows the imports Vite does, and rebuilds when a file a
  stylesheet or worker URL names changes.
  
  `Field`'s error no longer takes focus from its control, a disabled or
  read-only `Input` and `Textarea` can't be cleared, `Menu` takes mnemonics,
  `Switch` labels the `id` it is given, and `Autocomplete` takes a
  `defaultValue`.
- 4143d3c: The dev server reloads a shell once a module that was broken when it started is fixed.
- 5a7ecfa: - Saving a config module no longer replaces the shell you put on with `domicile dev` or `domicile load-shell`.
  - A `domicile.ts` config with settings and no `Shell` starts on manganese, instead of on an error page.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 003f7a8: A shell package that names a module it was published without, or names none, says so and how to fix it.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- 1953af8: `domicile dev` with a mistake in the shell, such as a typo in its entry file, says what is wrong and loads the shell once you fix it. It used to quit.
- 0f3235c: A shell or config is built again after Domicile is upgraded in place, as the deb, rpm and Arch packages do, instead of loading the module built against the old version.
- cfc4c78: Build a shell whose entry is in a subdirectory, such as `src/`, from its project's root, as `domicile dev` serves it: `/src/…` and `/public` paths and `.env` files work. A change to `.env`, `tsconfig.json` or a tool's config now rebuilds the shell.
- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.
- a2bf607: Editing a file a shell's or config's CSS names with `@import` or `url()` builds it again, a build that failed partway is never loaded from the cache, and builds leave no `domicile-config-*` directories in the temporary directory.
- 72548d7: A config module that doesn't build says why, with the file and line, instead of only "Bundle failed". So does a shell with a syntax error.
- 9045d2a: `shellBuild` moved from `@domicile-desktop/component-library/vite-shell` to the
  new `@domicile-desktop/sdk-vite` package, so the component library holds only
  UI. The shells, apps and builder import it from there, and `shell-simple` uses
  it instead of its own copy of the CSS plugin.
- c7b527c: `PortalDialogs` moved from `@domicile-desktop/component-library/PortalDialogs`
  to the new `@domicile-desktop/manganese-portal-dialogs` package. Each portal's dialog is
  its own `@domicile-desktop/manganese-portal-dialog-<name>` package, on the shared pieces
  in `@domicile-desktop/manganese-portal-dialog`, which has `shown-windows` and
  `source-name`. The component library exports `useSpringFrom` for the modal file
  picker.
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- ffe9c77: A shell or config that exports `options` builds when it imports a CSS module's classes by name.
- 3e5e3ff: `domicile` builds a project whose `vite.config` uses `shellBuild`, and a shell
  that has both a path alias and `options`. An edit to a file reached by an alias,
  an `import.meta.glob` or a `.vue` or `.svelte` file builds the shell again.
- 91fdd54: A program started without an environment of its own counts as reading every variable (`env` `{}`), as the runtime sandbox will count it. The Electron runtime starts its desktop programs from one file, and the policies list each start that inherits the environment.
- d340890: A config module that exports `shell`, which was ignored, is refused with an error that says to export `Shell`.
- 2bbccf4: Stopping the dev server while Vite is prebundling waits for the prebundle to finish, so it no longer fails with "Failed to write file".
- ffe3ed7: A shell that exports `options` builds when it imports a file with `?url` or `?raw`, without a Vite config too. Its options are bundled as the shell is.
- e5ebfbe: An edit in a shell's `public/` builds it again.
- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- d1cd0a1: `mount` throws what its component throws while first drawn, so `domicile load-shell` prints it and goes back to the shell before.
- 8834d78: A shell can import Sass and Less again, with `sass-embedded` or `less` in its project. Stylus and the `sass` package don't work, and an error says what to use.
- 2a89fb2: Settings no longer writes a second config beside a config module that replaced `domicile.json`, and a login with more than one config starts on the last config that worked. A mistake saved into a JSON config raises a notification, and notifications about config mistakes lead with the reason.
- 205fac7: An installed Domicile builds a shell that has a `vite.config`, and `domicile dev` serves one, with the runtime sandbox on.
- 9dda4ae: An edit to a file a config module reaches by a `tsconfig` path, a `package.json` `imports` name or `import "."` applies, instead of leaving the last values cached.
- Updated dependencies [a2bf607]
- Updated dependencies [2f9b6cf]
- Updated dependencies [0a21903]
- Updated dependencies [a1ac5d9]
- Updated dependencies [9045d2a]
- Updated dependencies [cec6c62]
- Updated dependencies [014cd90]
- Updated dependencies [56c09d7]
- Updated dependencies [7ec5e72]
- Updated dependencies [40359a6]
  - @domicile-desktop/sdk-vite@1.0.0

## 0.2.0

### Minor Changes

- 53ff70a: `domicile dev <entry>` serves a shell from its source with hot module replacement: an edit applies as you save, and with React Fast Refresh the shell keeps its state. Ctrl-C goes back to the shell it replaced. The engine reaches the builder's Vite dev server over a private socket, so no port opens.

### Patch Changes

- Updated dependencies [6f4cabd]
- Updated dependencies [02fe478]
- Updated dependencies [b7d85c0]
- Updated dependencies [394ecc7]
- Updated dependencies [2794947]
- Updated dependencies [d194a0d]
- Updated dependencies [ce56535]
- Updated dependencies [3977a25]
- Updated dependencies [728d513]
- Updated dependencies [86c57d9]
- Updated dependencies [dba9a81]
- Updated dependencies [382819f]
- Updated dependencies [4a4f057]
- Updated dependencies [5b3650f]
- Updated dependencies [2bf4b1b]
- Updated dependencies [1cbbfb5]
- Updated dependencies [adb0ef5]
- Updated dependencies [28238ca]
- Updated dependencies [69247ca]
- Updated dependencies [4799f21]
- Updated dependencies [14704ae]
- Updated dependencies [3600d3b]
- Updated dependencies [dabcc0c]
- Updated dependencies [133ce8a]
- Updated dependencies [b95da52]
- Updated dependencies [5fe0d76]
- Updated dependencies [6e41263]
  - @domicile-desktop/component-library@2.2.0

## 0.1.2

### Patch Changes

- Updated dependencies [f9bbf5d]
- Updated dependencies [62ccd23]
- Updated dependencies [c1988f7]
- Updated dependencies [e81703a]
- Updated dependencies [3d22f74]
- Updated dependencies [75708d7]
- Updated dependencies [50318b4]
- Updated dependencies [eeb9468]
  - @domicile-desktop/component-library@2.1.0

## 0.1.1

### Patch Changes

- @domicile-desktop/component-library@2.0.1

## 0.1.0

### Minor Changes

- 3757596: Manganese ships its CSS prebuilt, and the shell builder runs no Panda step: it only transpiles and bundles. Style custom bar items with a CSS import.
- 2d0838f: The shell builder loads the project's own `vite.config`, so a shell can add tools such as Tailwind. The builder's shell output settings and Domicile's packages override the config. Without one, it transpiles and bundles only. Manganese exports its Panda config, for a shell's own Panda setup.

### Patch Changes

- be59aae: Inboxes in the notification drawer: `runManganese({ inboxes })` lists inboxes above the notifications, and their unread conversations count toward the bell. An inbox is plain data (`Inbox.Watched` or `Inbox.Page`, from `@domicile-desktop/manganese-notifications/inbox`). New packages `@domicile-desktop/manganese-inbox-gmail` (`gmailInbox`) and `@domicile-desktop/manganese-inbox-google-messages` (`messagesInbox`, which opens in the drawer, widened, with a back button). The Gmail and Google Messages bar items stay, and export what the inboxes share. `SlideOver` gains `keepMounted`, `onBack` and `wide`.
- 5e0723d: Manganese page: why to pick it first (tiling, websites as windows, extensions), a bar item of your own with its capture, "Coming from Sway?", and a way to try it in a window before the keys. Install tabs now come from the install guide.
- 2ce51b8: A shell that exports no `options` is no longer run at build time, so a library that touches `document` on import no longer fails the build.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- e645e06: Shell author docs on the site, React first: a one-file quickstart, starting from manganese, the guides and the package references, each product with its own sidebar.
- Updated dependencies [bafd922]
- Updated dependencies [77fd631]
- Updated dependencies [a62f35a]
- Updated dependencies [923e65b]
- Updated dependencies [cb4d2f9]
- Updated dependencies [44eb13c]
- Updated dependencies [3980a9a]
- Updated dependencies [c7a232d]
- Updated dependencies [66d220b]
- Updated dependencies [a2def76]
- Updated dependencies [eca2588]
- Updated dependencies [f15f43a]
- Updated dependencies [7c8d9e2]
- Updated dependencies [fc3ee2f]
- Updated dependencies [9d0934e]
- Updated dependencies [a9a62e8]
- Updated dependencies [fa78a81]
- Updated dependencies [509f948]
- Updated dependencies [a2ee8ea]
- Updated dependencies [c80cd2a]
- Updated dependencies [f71cc09]
- Updated dependencies [aeb6f92]
- Updated dependencies [ab2d2f0]
- Updated dependencies [0e8c788]
- Updated dependencies [a1569c6]
- Updated dependencies [6fecbbd]
- Updated dependencies [258d9aa]
- Updated dependencies [d9f5353]
- Updated dependencies [fb9e591]
- Updated dependencies [14e6071]
- Updated dependencies [56e1c22]
- Updated dependencies [54472b5]
- Updated dependencies [506b12f]
- Updated dependencies [00e5da2]
- Updated dependencies [75b9403]
- Updated dependencies [3f7e261]
- Updated dependencies [b49fa3a]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [2d2289b]
- Updated dependencies [7a29c8f]
- Updated dependencies [4967b5d]
- Updated dependencies [be59aae]
- Updated dependencies [44d0983]
- Updated dependencies [7ac9e00]
- Updated dependencies [6825067]
- Updated dependencies [cd02e0e]
- Updated dependencies [840418d]
- Updated dependencies [7aa450b]
- Updated dependencies [a472a59]
- Updated dependencies [e1205bb]
- Updated dependencies [40d7378]
- Updated dependencies [670713c]
- Updated dependencies [e7cbd52]
- Updated dependencies [8bc5b85]
- Updated dependencies [4ee2c21]
- Updated dependencies [3146073]
- Updated dependencies [e83ec4a]
- Updated dependencies [7a786a4]
- Updated dependencies [4759ab2]
- Updated dependencies [0f4582e]
- Updated dependencies [d80e2f5]
- Updated dependencies [58d2cfe]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [a5bff8c]
- Updated dependencies [52a1d65]
- Updated dependencies [3e5b976]
- Updated dependencies [d138939]
- Updated dependencies [4064278]
- Updated dependencies [f4a973d]
- Updated dependencies [341debf]
- Updated dependencies [599d60f]
- Updated dependencies [74a9564]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [c4fe915]
- Updated dependencies [065ff4b]
- Updated dependencies [1e2aeca]
- Updated dependencies [b39d80e]
- Updated dependencies [21b82af]
- Updated dependencies [427c184]
- Updated dependencies [ee63a45]
- Updated dependencies [5a6a4fc]
- Updated dependencies [25b9bd3]
- Updated dependencies [113dabe]
- Updated dependencies [0bd0d2a]
- Updated dependencies [b741b92]
- Updated dependencies [570e7bb]
- Updated dependencies [2edc3c1]
- Updated dependencies [b241f68]
- Updated dependencies [5d2376e]
- Updated dependencies [6c3db42]
- Updated dependencies [63728a9]
  - @domicile-desktop/component-library@2.0.0

## 0.0.1

### Patch Changes

- 0ff84ad: The Gmail item reads the inbox with the Gmail API and signs in with OAuth. It takes a `client` prop: a Google Cloud OAuth client of the Desktop app type.
- Updated dependencies [2056529]
  - @domicile-desktop/component-library@1.0.0
