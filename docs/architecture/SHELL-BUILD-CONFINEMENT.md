# Shell build confinement

Building a shell runs its code before it ever draws: its `options` export, its
`vite.config`, a config module, and the packages they import. Those run in a
box that reaches the shell's own project and Domicile's install, and none of
the user's other files, variables or running programs.

## Who runs what

`tools/builder` is two processes:

- **The builder** reads the entry's import graph, picks what each step may
  reach (`src/reach.ts`), and moves finished output into the cache. It runs
  none of the shell's code.
- **A confined step** is `bun`, installing packages, or the builder again with
  `--confined <scratch>`, which bundles, evaluates or serves. It starts through
  `domicile-confine` (`platform/core/confine`).

| | Install | Build, evaluate, serve |
|---|---|---|
| Reads | the project, the user's registry settings, certificates | the project, Domicile's install, files the user's own code imports |
| Writes | the project, a package cache of its own, scratch | scratch, and in a project with a `panda.config`, `styled-system` and `node_modules/.panda`. The dev server also writes Vite's cache and its socket |
| Network | internet sockets | none. The dev server listens on its socket |
| Variables | locale, proxy, registry, and those the registry settings name | locale, and those the user's own files name |

Every step also reads the system's programs and libraries (`src/files.rs`).

## `domicile-confine`

`domicile-confine [--read P] [--write P] [--internet | --listen] [--installs] -- program args…`
starts the program confined, and stays beside it until it ends:

- **Landlock** refuses every path not listed. From version 6 it also refuses
  signals and abstract sockets outside the box.
- **seccomp** refuses sockets the step wasn't given, and system calls that go
  around Landlock or that a build has no use for.
- Open files are closed, and privileges can't be gained.
- The program and all it started end with the builder, and what it leaves
  running ends with it. Asked to stop, it has five seconds.
- Everything the program starts is held to the same.
- **Each program reads its own `/proc/self/maps`** (`src/own_maps.rs`). Dart,
  which compiles Sass, and Bun stop without it. Landlock can't say "its own",
  and all of `/proc` would show the user's other programs. So the kernel asks
  `domicile-confine` about each file opened to read. It answers that one name,
  and leaves every other to Landlock.

## Key decisions

- **Landlock over namespaces (`bubblewrap`).** It needs no extra package, no
  setuid helper and no unprivileged user namespaces, which some distributions
  turn off.
- **No box, no build.** Without Landlock the build fails and says so. A
  fallback would run the code unconfined just where nobody would notice.
- **The user's own files may name variables; a package's may not.** A user's
  config reading `process.env.NAME` is common, and a package asking for a token
  is what the box is for.
- **A package cache for each project.** A project's lockfile says what a name
  and version download, so a shared cache would hand one project's answer to
  the others. `BUN_INSTALL_CACHE_DIR` still names another.
- **Bun never runs in a downloaded package's directory**, where the package's
  own settings and lockfile would apply. It runs in the project Domicile wrote
  for it, and adds the package's build tools there.
- **The builder reads no Bun settings.** A `bunfig.toml` or `.env` where
  `domicile` is run applies to installs alone, in the box.
- **A project never holds the user's home.** A `package.json` there makes
  neither a project nor a workspace of it, and a shell directly in it doesn't
  build.
- **Nothing a step prints is taken as the builder's word.** A line that would
  read as a step is marked as log (`src/said.ts`). A path a package names must
  be inside its own project.
- **It adds to the [runtime sandbox](RUNTIME-SANDBOX.md)**, which holds the
  builder's own packages and stops at the shell's code.

## Not covered

- What the built shell does once it runs.
- A package can still shape the output of the build it is part of, and what
  is in `styled-system` and `node_modules/.panda` in a Panda project.
- Before Landlock version 6 (Linux 6.12), a step can signal the user's other
  processes.
- A step can't change a file's mode, even in scratch, so `fs.cp` fails;
  `fs.copyFile` works.
- A step can see that a file it can't open is there, and its size and times.
- If `domicile-confine` itself is killed, or a program starts others faster
  than it can end them, some may stay running, in the box.
- The five seconds a stopped step gets count from a signal to
  `domicile-confine` itself, or from the step's end. One sent to a whole group,
  as Ctrl-C is, reaches the step alone.
- The dev server can listen on any abstract socket name that is free, and
  watch any directory the user can list, which names files as they are used.
- Where `kernel.yama.ptrace_scope` is 2 or 3, no program a step starts can read
  its own memory map, so Sass doesn't compile.
- Of its own `/proc` entry, a program a step starts reads only the memory map.
- A project the user downloads and builds by path counts as the user's: its
  own files may name variables.
- An install reaches any internet address, including this computer's own.
