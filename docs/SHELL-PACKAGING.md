# Packaging a shell

How to build a shell into one module and ship it. Part of
[WRITING-A-SHELL.md](WRITING-A-SHELL.md).

## Bundling

`domicile ./src/index.ts` builds a shell for you
([Distributing](#distributing)), so you need none of this to run one. To ship
a built module, build it yourself with Vite. This starts a complete project,
the files below (`--no-react` for JavaScript):

```sh
bun create @domicile-desktop/shell my-desktop
```

```
my-desktop/
  package.json
  tsconfig.json
  vite.config.ts
  src/
    index.tsx (or index.ts)
    options.ts
    style.css
```

<!-- tab: React -->

```json
{
  "name": "my-desktop",
  "version": "1.0.0",
  "type": "module",
  "domicile": { "shell": "dist/shell.js" },
  "files": ["dist"],
  "scripts": { "build": "vite build", "check": "tsc" },
  "devDependencies": {
    "@domicile-desktop/sdk": "latest",
    "@domicile-desktop/sdk-react": "latest",
    "@domicile-desktop/sdk-vite": "latest",
    "@types/node": "^24",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "react": "^19",
    "react-dom": "^19",
    "typescript": "^7",
    "vite": "^8.2.2"
  }
}
```

```tsx
// src/index.tsx
/// <reference types="@domicile-desktop/sdk-react/elements" />
/// <reference types="vite/client" />
import "./style.css";

import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { mount } from "@domicile-desktop/sdk-react/mount";
import { useShellOptions } from "@domicile-desktop/sdk-react/use-shell-options";
import { useWindows } from "@domicile-desktop/sdk-react/windows";
import { options } from "./options";

export { options } from "./options";

/** Every window side by side. */
const Desktop = () => (
  <main style={{ gap: useShellOptions(useDomicile(), options).gaps }}>
    {useWindows()
      .filter((window) => window.parent === undefined)
      .map((window) => (
        <app app-id={window.appId} key={window.appId} />
      ))}
  </main>
);

export const Shell = mount(Desktop);
```

<!-- tab: JavaScript -->

```json
{
  "name": "my-desktop",
  "version": "1.0.0",
  "type": "module",
  "domicile": { "shell": "dist/shell.js" },
  "files": ["dist"],
  "scripts": { "build": "vite build", "check": "tsc" },
  "devDependencies": {
    "@domicile-desktop/sdk": "latest",
    "@domicile-desktop/sdk-vite": "latest",
    "@types/node": "^24",
    "typescript": "^7",
    "vite": "^8.2.2"
  }
}
```

```ts
// src/index.ts
/// <reference types="vite/client" />
import "./style.css";

import { watchShellOptions } from "@domicile-desktop/sdk/options";
import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import { options } from "./options";

export { options } from "./options";

/** Every window side by side. */
export const Shell: ShellModule = (root, domicile) => {
  const main = document.createElement("main");
  root.append(main);
  const shown = new Map<string, HTMLElement>();
  const show = () => {
    const windows = domicile.windows.list.filter(
      (window) => window.parent === undefined,
    );
    for (const [appId, app] of shown) {
      if (!windows.some((window) => window.appId === appId)) {
        app.remove();
        shown.delete(appId);
      }
    }
    // A window keeps its element: a new one would drop a drag in it.
    for (const { appId } of windows) {
      if (!shown.has(appId)) {
        const app = document.createElement("app");
        app.setAttribute("app-id", appId);
        main.append(app);
        shown.set(appId, app);
      }
    }
  };
  show();
  domicile.windows.on("change", show);
  watchShellOptions(domicile, options, ({ gaps }) => {
    main.style.gap = `${gaps}px`;
  });
};
```

<!-- /tabs -->

```ts
// src/options.ts
import { defineOptions, option } from "@domicile-desktop/sdk/options";

/** What the user can change in Settings. */
export const options = defineOptions({
  gaps: option.number("Gap between windows", 8, { max: 64, min: 0 }),
});
```

```ts
// vite.config.ts
import { shellBuild } from "@domicile-desktop/sdk-vite";
import { defineConfig } from "vite";
import { options } from "./src/options.ts";

const shell = shellBuild({
  entry: "src/index.tsx", // src/index.ts in JavaScript
  options,
});

export default defineConfig({
  base: "./",
  build: { ...shell.build, outDir: "dist" },
  plugins: shell.plugins,
});
```

```json
// tsconfig.json
{
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "jsx": "react-jsx",
    "lib": ["esnext", "dom", "dom.iterable"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "noEmit": true,
    "strict": true,
    "target": "esnext",
    "types": ["node"]
  },
  "include": ["src", "vite.config.ts"]
}
```

```css
/* src/style.css */
main {
  display: flex;
  height: 100vh;
  padding: 8px;
  box-sizing: border-box;
}

app {
  flex: 1;
  border-radius: 8px;
}
```

```sh
bun install
bun run check
bun run build
domicile .
```

[`shellBuild`](/platform/sdk/vite/README.md) sets what a shell needs. Each
fails silently without it, so set them too in a config of your own:

- **`rollupOptions.input`:** a script, not an HTML file, so no HTML document is
  emitted.
- **`output.entryFileNames`:** fixed. Vite hashes it by default, and the path
  is what users pass to `domicile`.
- **`preserveEntrySignatures: "exports-only"`:** keeps the `Shell` export. An
  app build drops it, along with all code only it reaches.
- **CSS in the module:** Vite extracts imported CSS into a separate file for a
  `<link>`, and Domicile's document has none.
  - **`cssCodeSplit: false`:** one stylesheet for the whole shell. Otherwise a
    lazy `import()` waits for a stylesheet of its own, which is no longer
    there, and fails.
  - **`renderBuiltUrl`:** Vite writes a `url()` relative to the stylesheet's
    file. In a `<style>` it resolves against the document instead.

It also writes, beside the module:

- `options.json`, which the Settings app draws your
  [options](WRITING-A-SHELL.md#options) from.
- `package.json`, if yours names [origins](#network).

`base: "./"` is yours to set: it makes emitted URLs relative to Domicile's
document. `outDir` is up to you.

`domicile`'s builder sets all of these itself, and resolves
`@domicile-desktop/*` and React from the running Domicile. A standalone build
bundles its own copies.

`shellBuild` also gives each package in the module only what it was granted
([Dependencies and what they may use](WRITING-A-SHELL.md#dependencies-and-what-they-may-use)).
A module built without it runs whole, with every power.

Other rules:

- **Dependencies:** the bundle must contain everything. Nothing resolves at
  run time and there is no `node_modules`. Vite's browser build does this by
  default.
- **Theme flash:** the screen stays black until `Shell` returns, and
  `domicile.theme.current` can be `undefined` for a few milliseconds. Either
  paint in a default theme and switch on `theme.on("change")`, or paint in the
  last theme you saw (manganese does this) and correct on the first
  `change`.

## Scripts

The page's Content-Security-Policy has `script-src 'self'
'wasm-unsafe-eval'`, so only files under the module's directory run.
Markup from outside (a notification body, window title or file name put in
`innerHTML`) cannot run script with the desktop.

Those files may compile WebAssembly, so a shell can be written in Rust or any
language that targets wasm. See [`examples/shells/dioxus`](/examples/shells/dioxus).

The shell is cross-origin isolated without COOP or COEP headers:
`crossOriginIsolated` is true and `SharedArrayBuffer` works, so threaded wasm
runs. Nothing it loads is checked for CORP. See
[DOMICILE-SCHEME.md](/docs/architecture/DOMICILE-SCHEME.md#cross-origin-isolation).

Refused:

- inline `<script>` elements and `on…` attributes
- `javascript:` URLs
- `eval`, `new Function` and string `setTimeout`
- `blob:` and `data:` scripts and workers

Vite's build emits none of these. A library that probes for `eval` and falls
back, such as Zod, logs one violation to the console. Inlined CSS and `style`
attributes work.

## Network

The page and its workers load only from:

- the shell's own files
- `data:` and `blob:` URLs, except a stylesheet from either or a frame from
  `data:`
- `domicile://` pages and the user's files, except stylesheets

For anything else, name its origin in the nearest `package.json` above the
module or entry. Given a directory or a package, that is its own:

```json
{
  "domicile": {
    "origins": ["https://api.example.com", "wss://live.example.com"]
  }
}
```

- An origin is a scheme (`https`, `http`, `wss` or `ws`), a lowercase name or
  IPv4 address and a port if it is not the scheme's default. No path, no
  wildcard and no IPv6 address, which a policy can't name; anything else is
  refused, with the reason.
- `https://` does not cover `wss://`. Name both if you need both.
- WebRTC never connects in the shell's page, whatever it names. Put a page
  that calls in a `<webview>`.
- A named origin serves `fetch`, WebSockets, images, fonts, styles, media and
  frames. It never serves scripts or workers.
- An address that redirects needs every origin on its way.
- An `<iframe>` has an origin of its own, even an empty one, a `srcdoc`, a
  `blob:` or a file of the shell's. The page can't read or change what it shows
  (`contentDocument` is `null`), and it loads none of the shell's files, scripts
  among them. To draw something of yours, draw it in the page. A PDF of the
  user's shows in one; a PDF of the shell's own or from a `blob:` does not.
- `<webview>` and `<app>` load what they like: their pages have their own
  rules.
- For an address you can't know ahead, such as a feed the user types in, use
  `domicile.browser.fetch`, which returns text.
- A shell that runs manganese, built by `domicile`, also gets
  [manganese's own](/shells/manganese/shell/package.json). With your own Vite,
  name them yourself.
- `domicile load-shell` applies the new shell's list. A running `domicile dev`
  needs a restart to read a changed one.

A refused load fails like a network error, and the console names the
directive that refused it.

## Distributing

A shell is a directory containing a module:

```
my-desktop/
  dist/
    shell.js
```

Ship it any way (tarball, git checkout, Nix derivation) and pass the module
path:

```sh
domicile ./my-desktop/dist/shell.js
```

- Or pass the directory, with the module named in its `package.json`, as a
  package does:

  ```json
  { "domicile": { "shell": "dist/shell.js" } }
  ```

  A directory with no `domicile.shell` is refused.
- Files next to the module are served. Nothing above its directory is.
- To publish to npm, build, then run `npm publish`. Keep `dist` in `files`: npm
  otherwise leaves out what git ignores. Anyone then runs it with
  `domicile my-desktop`.
- `domicile my-desktop` keeps the version it first installed. To update, a user
  names the new one: `domicile my-desktop@1.0.1`. Say so in your release notes.
- Publish from GitHub Actions or GitLab CI with `npm publish --provenance`
  ([how to](https://docs.npmjs.com/generating-provenance-statements)), and
  Domicile tells people which project your shell came from. Without it, or once
  you publish a version by hand, it says nobody can tell. Then, and after
  a move to another project, people type your shell's name to update it.
- `domicile github:me/my-desktop` runs a repository as it is committed. Commit
  `dist`, or name the source in `exports` instead of `domicile.shell` and
  Domicile builds it. The packages the source imports then go in
  `dependencies`.
- A shell that names [origins](#network) or lists
  [permissions](/docs/SHELL-PERMISSIONS.md) ships its `package.json` too.
  `shellBuild` writes one with them beside the module.

`domicile` can also build a shell from source:

```sh
domicile ./my-desktop/src/index.ts       # an entry file
domicile my-cool-shell                   # an npm package
domicile github:me/my-cool-shell         # a repository
domicile @domicile-desktop/manganese     # Domicile's own, prebuilt
```

- `domicile load-shell` and a JSON config's `shell` take the same forms.
  Relative paths resolve from the working directory, or from the config file.
- A `.js` with no bare imports is a bundle and is served as is. So is one the
  nearest `package.json` names in `domicile.shell`. Any other `.js`, `.ts` or
  `.tsx` is an entry and is built.
- An entry's packages go in the nearest `package.json` and `bun.lock` above
  it, created next to it if there are none.
  `"installs": false` under `domicile` in that `package.json` refuses to add
  any, for a shell whose code you didn't write. `"outside": false` keeps its
  build to that directory, and gives it none of your variables.
- `@domicile-desktop/*` and React always come from the running Domicile.
- The build transpiles and bundles only. For other tools (Tailwind, Panda,
  PostCSS), add a `vite.config` to the project: see
  [Build config](#build-config).
- Sass and Less work once the project has the compiler: `bun add --dev
  sass-embedded` or `bun add --dev less`. The `sass` package and Stylus don't.
- A package with a prebuilt module declares it in `package.json` as
  `"domicile": { "shell": "dist/shell.js" }` and is served as is. Otherwise it
  is built from its entry.
- Builds are cached under `$XDG_CACHE_HOME/domicile/shells`, keyed on every
  module the build reads outside `node_modules`, the files their CSS and
  `new URL(…, import.meta.url)` name, the project's `public/` and its `.env`,
  `tsconfig` and `*.config` files, the lockfile and Domicile's install. A cache
  hit builds nothing.
- A new file that matches an `import.meta.glob` builds again when the project
  has another match beside it. Otherwise, edit the entry.
- A package's version, and the version of every package it is built with, are
  kept from the first time it runs, in `$XDG_STATE_HOME/domicile/shells`. Later
  starts run the same versions, also after the cache is cleared.
  [`domicile update-shell`](CLI.md#domicile-update-shell-shell) moves to a newer
  one.
- [Who published a package](/tools/builder/README.md#who-published-a-shell) is
  checked as it installs and updates. One whose signature is wrong isn't
  installed.
- A package's build may import packages its `package.json` doesn't list. They
  are installed at the versions its `devDependencies` name, or else the newest.
- On first start, a build that takes over 500 ms runs behind a splash
  ([`shell-splash`](/shells/splash/README.md)).
- When the first build of the shell your usual config names fails, the desktop
  starts on manganese, and a notification says why.
- When the first build of a shell named on the command line, or by a
  `--config` file, fails, the error is printed, or shown on the splash, and
  the desktop does not start.
- A failed `load-shell` prints the error and keeps the running shell.

## Build config

`domicile` builds an entry with Vite, transpiling and bundling only. Packages
ship their CSS prebuilt: manganese's covers all of its packages, the
component library's components each load the library's own, and
`PortalDialogs` loads one for every portal dialog.

To add a tool, put a `vite.config` in the entry's project (the directory with
its `package.json`, or the entry's own directory). For Tailwind:

```ts
// vite.config.ts
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [tailwindcss()] });
```

```css
/* style.css, imported by the entry */
@import "tailwindcss";
```

PostCSS plugins go in the `vite.config` too, as `css.postcss`. An installed
Domicile refuses a `postcss.config`.

### Panda with manganese's tokens

`css()` from `@domicile-desktop/manganese/css` only names classes. To get
rules for your own calls, run Panda with manganese's config:

```sh
bun add -d @pandacss/dev@2 @domicile-desktop/manganese
```

```ts
// panda.config.ts
import manganese from "@domicile-desktop/manganese/panda.config";
import { defineConfig } from "@pandacss/dev";

export default defineConfig({
  ...manganese,
  importMap: "@domicile-desktop/manganese",
  include: ["./*.tsx"],
  outdir: "styled-system",
  preflight: false,
});
```

```ts
// vite.config.ts
import panda from "@pandacss/dev/postcss";
import { defineConfig } from "vite";

export default defineConfig({
  css: { postcss: { plugins: [panda({ cwd: import.meta.dirname })] } },
});
```

```css
/* style.css, imported by the entry */
@layer reset, base, tokens, recipes, utilities;
```

- Install the manganese version your Domicile runs. Its config sets the class
  name hashing, so a different version can name classes differently.
- `include` lists your files; keep `node_modules` out of it.
- The [builder's tests](/tools/builder/fixtures/panda-shell) build
  this setup.

### What a build can reach

A build runs your entry's `options`, your `vite.config` and the packages they
import. They can read:

- your project, or the workspace it is in
- a file outside it that your entry imports, or a package your `package.json`
  names by path
- the variables your own files name, as `process.env.NAME`. A package's files
  can't ask for one

They can't read your other files or variables, write outside the build's
cache, or use the network. Programs they start can't either. A build that tries
fails with `EACCES` or `EPERM`.

- **A tool that needs a file elsewhere:** copy the file into the project.
- **A build that downloads something:** download it beforehand, as a script of
  your own.
- **A tool that writes into the project**, such as code generation: run it
  yourself before the build. With a `panda.config`, a build may write
  Panda's default `outdir`, `styled-system`.

Installing packages can use the internet, your proxy and your registry
settings, and can write only to the project and Domicile's own package cache.
A dependency linked with `bun link`, or cloned with your SSH key, can't be read:
name it by path, or publish it to a registry.

- **A shell directly in your home directory** doesn't build, since a build
  reads its shell's whole directory. Keep it in one of its own.
- **A package that needs a build tool** lists it in `devDependencies` with a
  version. Its own lockfile, `.npmrc` and `bunfig.toml` aren't used.

This needs Linux 5.19 or later with Landlock, which most distributions turn
on.

### What the builder adds

- The config's plugins and settings apply. `domicile` sets the output
  ([Bundling](#bundling)) and resolves `@domicile-desktop/*` and React from
  the running Domicile, over the config's own settings.
- Packages the config imports are installed like the entry's.
- Start a path alias with `@/`, `~` or `#`, as in `@/bar`. `domicile` installs
  any import that could name a package, such as `components/bar` or
  `@app/bar`, from npm, even if the config has an alias for it.
- A shell that exports [`options`](WRITING-A-SHELL.md#options) is built a second
  time with the config, for `domicile` to read them outside a page.
- The cache key covers the config, the files it imports, and the `*.config.*`,
  `.env` and `tsconfig` files beside it, such as `panda.config.ts`. Any other
  file a tool reads by name is not covered, nor is a stylesheet that another
  imports by an alias: edit the entry to rebuild.

Users of your shell never run `domicile-compositor` and do not need a config
file.
