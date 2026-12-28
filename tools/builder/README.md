# @domicile-desktop/builder

Builds a shell module from a user's TypeScript or JavaScript file, so a desktop
can be configured without a project or build step. See
[SHELL-PACKAGING.md](../../docs/SHELL-PACKAGING.md#distributing) and
[THE-DOMICILE-BINARY.md](../../docs/architecture/THE-DOMICILE-BINARY.md#domicile-builds-shells-nothing-else).

## Usage

```sh
domicile-builder \
  (--entry <file> | --package <spec> --pins <dir> | --evaluate <config>) \
  --domicile <install> --cache <dir> --confine <domicile-confine>
domicile-builder (--update <spec> | --updates) --pins <dir> \
  --domicile <install> --cache <dir> --confine <domicile-confine>
domicile-builder --serve <file> --socket <path> --domicile <install> --cache <dir> \
  --confine <domicile-confine>
```

- **`--entry`**: build a local file, such as `~/.config/domicile/domicile.tsx`.
- **`--package`**: install an npm or `github:` package into its own project
  under the cache. Use the module its `package.json` names in
  `"domicile": { "shell": "…" }`, or build its entry.
- **`--pins`**: where the `package.json` and `bun.lock` of each package that
  has run are kept. A package with a pin installs exactly that.
- **`--update`**: install and build the newest version of a package that has a
  pin, or the version the spec names, and report what it changes. Then read
  stdin to its end: `accept` switches to it, and anything else keeps the pin.
- **`--updates`**: report each pinned package's version and the one it can
  update to, without downloading any.
- **`--min-release-age <days>`**: with `--package`, `--update` or `--updates`,
  skip versions published more recently. Bun applies it, to dependencies too.
- **`--evaluate`**: run a config module and write every export except `Shell`
  and `options` as the compositor's JSON config.
- **`--serve`**: serve a local file with Vite's dev server on the unix socket
  `--socket`, for `domicile dev`, until stopped. Updates go out over
  requests, since the shell's page cannot open a WebSocket
  ([DOMICILE-SCHEME.md](../../docs/architecture/DOMICILE-SCHEME.md#dev-server)).
- **`--domicile`**: Domicile's install, laid out like this repo:
  `shells/manganese/shell` with its `node_modules` and `styled-system`.
- **`--confine`**: [`domicile-confine`](../../platform/core/confine), which
  holds every step that runs the shell's code, and every package install, to
  the files it needs
  ([SHELL-BUILD-CONFINEMENT.md](../../docs/architecture/SHELL-BUILD-CONFINEMENT.md)).

## Output

Each step is one JSON line on stdout. Other stdout lines are tool logs.

```json
{"step":"resolving"}
{"packages":["date-fns"],"step":"installing"}
{"step":"bundling"}
{"cached":false,"module":"shell.js","origins":[],"package":{"permissions":["sound"],"publisher":{"repository":"https://github.com/me/my-shell"},"spec":"my-shell"},"root":"<cache>/<key>","step":"built"}
{"cached":false,"config":"<cache>/configs/<key>.json","shell":true,"step":"evaluated"}
{"name":"my-shell","published":"December 2","publisher":{"repository":"https://github.com/me/my-shell"},"step":"installed","version":"2.3.1"}
{"module":"domicile-dev-shell.js","origins":[],"package":{"spec":"<project>"},"socket":"<socket>","step":"serving"}
```

`--update` and `--updates` report `looking`, then:

```json
{"changes":"<file>.diff","files":{"packages":{"added":2208,"changed":31,"removed":140},"shell":{"added":412,"changed":6,"removed":97}},"from":"2.3.1","name":"my-shell","packages":[{"from":["10.29.1"],"name":"preact","to":["10.29.4"]}],"published":"December 12, 10 days ago","publisher":{"change":"same","to":"https://github.com/me/my-shell"},"spec":"my-shell","step":"update","to":"2.4.0","unreadable":["my-shell/dist/shell.js"]}
{"step":"updated"}
{"step":"kept"}
{"spec":"my-shell","step":"current","version":"2.4.0","waiting":{"age":"a day old","version":"2.5.0"}}
{"from":"2.3.1","spec":"my-shell","step":"listed","to":"2.4.0"}
```

`installed` comes once, when a package first gets its pin. `updated` or `kept`
follows the answer to `update`. A `listed` whose update can't be looked up has
`why` in place of `to`.

`serving` comes once the dev server listens; it then runs until stopped.

On failure it prints `{"step":"failed","why":"…"}` and exits non-zero.

`publisher` is `{}` when nobody can tell who published the shell, and absent for
one that isn't from a registry. In `update` its `change` is `same`, `other`,
`lost`, `found` or `unknown`.

## Who published a shell

`npm publish --provenance` leaves npm a record of the project a version was
built from. The project's build signs it with a certificate from
[Sigstore](https://www.sigstore.dev). The builder checks that record right after
an install, before anything the shell brought runs:

| | Module |
|---|---|
| Ask npm for the record, for a package npm's own registry served | `src/npm-attestations.ts` |
| Check its signature, and that it is for the files the lockfile names | `src/publisher.ts` |
| Compare it with the last version's, kept with the pin, or looked up if it isn't | `src/publisher-change.ts` |

- **It says where a shell came from, not what it does.** An author can publish a
  harmful shell with a good signature.
- **The project comes from the certificate**, not from the record's own text,
  which the project writes. Only GitHub's and GitLab's are believed.
- **The same project is the same host, project id and owner id.** A project may
  be renamed. One given to another owner counts as another.
- **A wrong signature refuses the install.** So does npm not answering, since a
  missing record is what an attack looks like. A shell that is installed starts
  without asking npm.
- **A record this Domicile can't judge counts as none.** Sigstore changes its
  keys about once a year (`src/trusted-root.json`), and an old Domicile must not
  call each new shell a forgery.
- **Only the shell's own package is checked**, not the packages inside it.
  `update` lists those that changed.
- **Another registry isn't checked**, and npm isn't told the package's name.

## Build steps

| Step | Module |
|---|---|
| Read every local file and package the entry and the project's `vite.config` import | `src/graph.ts` |
| Find the project (nearest `package.json` above the entry, else the entry's directory). `bun add --ignore-scripts` imports it doesn't list | `src/project.ts`, `src/install-packages.ts` |
| Key the cache on the files, the project's `public/` and settings (`.env`, `tsconfig.json`, `*.config.*`), lockfile and Domicile install (its path, and the `version` file beside it). A cache hit takes under a second | `src/project.ts` |
| Key it too on the modules only the last build found, such as an alias's or a glob's, listed in `<cache>/found/` | `src/found-files.ts` |
| Copy a package's prebuilt module, with what is beside it, to a place in the cache for its version. An update replaces the package, and a running desktop still loads files of the old one | `src/main.ts` |
| Bundle with vite: transpile and bundle only, CSS imports included. The project's `vite.config`, if any, adds its plugins; the shell's output settings override it. `@domicile-desktop/*` and React resolve from Domicile's install. Packages ship their CSS prebuilt | `src/bundle.ts`, `src/vite-config.ts` |
| Write the entry's `options` export to `options.json` beside `shell.js`, for the Settings app. Runs the entry in Bun only if it exports `options`, bundled with the project's `vite.config` if it has one | `src/evaluate.ts`, `src/options-module.ts` |

All but the last two run in the builder. Those run in a second copy of it,
started in a box (`src/confined.ts`, `src/confined-steps.ts`) that reaches what
`src/reach.ts` says.

## Test

```sh
bun run test:unit    # src/bundle.test.ts builds against this checkout
bun run test:types
bun run test:e2e     # what a build can reach; needs cargo
```
