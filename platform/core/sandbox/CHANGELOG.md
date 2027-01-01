# @domicile-desktop/sandbox

## 0.1.0

### Minor Changes

- 3169385: The runtime sandbox passes the host's objects to each sandboxed file through one membrane, and reports a write to a shared host object (a global, a built-in module, what is read from them), an async hook or a diagnostics channel subscription as `eval`.
- 1883c93: The runtime sandbox runs under Node too: `node --import=…/loader.ts`, and `sandboxedNodeArgs` for tests.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.

### Patch Changes

- 94194ca: The runtime sandbox removes a `process` listener another package added, as plain Bun does, and `process.listeners()` lists listeners as they were added.
- d85ca6c: The runtime sandbox checks the files a package's `fs` opens the same way under Node as under Bun, whichever file calls it.
- 8eff441: A sandboxed package can send a child process, a worker or a port its own objects and what it received, and `structuredClone` them, again: they reached the clone as wrappers, which it refused (VSCodium's main failed to start).
- 67541c4: The runtime sandbox counts every `Worker` as `eval`, its own package's files too: a worker runs outside the sandbox.
- d32fb6d: The runtime sandbox reports each use of code under the policy list the security gate files it under (`eval`, `loadsCode`, `native`, `exposesHost`, `patchesShared`), and a file's entry in one list grants only that list's uses. A `Worker` that runs code rather than a file counts as `eval`. Electron's swap of Node's `_resolveFilename` for an app's `module.registerHooks` now happens in its hand-off file, under `patchesShared`.
- ddafa71: Lockdown keeps `RegExp.escape`, so Claude Desktop 19's main process starts under the sandbox.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
- 590c1db: The runtime sandbox checks the global `Worker` (Bun's) as `programs`, `env` and `eval`, as it already checks `node:worker_threads`' `Worker`: a worker runs outside the sandbox with every variable in its `process.env`, so a package needs those grants to start one.
- 1a070ad: The sandbox's loader checks a process's graph without zod, about 4 MiB less memory in every sandboxed Bun process.
- 746930d: Each sandboxed Bun process loads only its own entry's module graph (`sandbox-graphs/<entry>.json`), so an Electron app's processes no longer hold the builder's modules: about 50 MiB less for VSCodium's four processes.
- 71e9725: An uncaught exception in a sandboxed Bun process goes to the process's own listeners, as in plain Bun, so an Electron app keeps running past one as it does on Electron. SES's own listener exited the process, which closed VSCodium a few seconds after it opened. One that no listener hears still ends the process, now with exit code 1 instead of 255. Rejections nothing handles are reported as before.
- 7aec2f9: The runtime sandbox now counts `CLASSPATH`, `GEM_HOME`, `GEM_PATH`, `BUNDLE_GEMFILE` and `BUNDLE_PATH` in a started program's environment as running code, like `PYTHONPATH`, `NODE_PATH` and `PERL5LIB` already were: each tells a runtime (the JVM, RubyGems, Bundler) where to load code from, so setting one for a child reaches code a package's policy must grant.
- 67541c4: Sandboxed package code needs a `native` grant for `Bun.file` and `Bun.write` of a local file by name, which could reach the process's own files under `/proc`; `fs` checks those instead. The Electron host serves and logs files through `fs`.
- 207b984: A sandboxed package can promisify a checked function (`child_process.exec`) more than once.
- 837dc71: The runtime sandbox checks a proxy variable (any scheme's `*_proxy`, `CURL_HOME`, `WGETRC` and the like) in a started program's environment as endpoint `{}`, as it does one set in `process.env`, and a package manager's settings (`npm_config_*`, `YARN_*`) as programs `{}`.
- 67541c4: Sandboxed package code can't read or write the process's own files under `/proc` through `fs` (its variables, its memory) without a `native` grant.
- 081b56f: VS Code's extension host and shared process start under Domicile's Electron: a utility process gets Electron's `net`, and SES lets a function's own `apply` and `call` be set.
- bee41fa: An Electron app's `http.get` and `https.get` with `agent: false` work: Node's HTTP client makes the request's agent, which the runtime sandbox refused.
- 2f7faac: The runtime sandbox and the security gate check `process.kill` as `native`: it signals any process the user owns, so a package now needs a grant for it. The sandbox checks every `process` member the gate hasn't cleared (`_kill`, `_debugProcess`) as `native` too, as the gate files it.
- 3762cc4: A sandboxed process's unhandled emitter error is thrown as Bun's own again, not as "Error.isError is not a function": SES's lockdown dropped `Error.isError`, which Bun's `node:events` calls.
- 737aee0: The sandbox finds a program on the startup PATH itself, skipping relative folders, from the file's own mode and `fs.constants` as they were at start, and the console spy for tests needs no handle on `console`, so neither hands a host object on. The Electron host's hand-offs of host power to the app (the `node:module` copy with `registerHooks`, `original-fs`, `process`'s members and its uncaught-error listeners) each live in `host-hand-offs.ts` and do nothing else, the sandbox reads the host's globals in `host-globals.ts` alone, the procedural cosmetic filters read the page's window as `window`, and test support adds `onElement` for a patched element method that hands on no `this`.
- 67541c4: The runtime sandbox counts a program started with no `env` of its own, and every `Bun.$` command, as reading every variable (`env {}`): pass the child an explicit `env`.
- 67885e3: The runtime sandbox no longer counts a proxy variable a child inherits unchanged from the host's own environment as reaching any address: the proxy the user set, which the host already uses, adds no reach when it's passed through. An Electron app's utility process (as VSCodium starts one) no longer dies when `HTTPS_PROXY` is set. A proxy the host doesn't hold, a changed value, or one carried in the variable's key is still counted.
- ee62ad5: The runtime sandbox's proxies share one set of traps instead of making about 21 frozen functions each: an Electron app's main process takes several MiB less memory.
- f9c3269: The runtime sandbox refuses an `EventSource`: it follows redirects itself, so checking its address wouldn't limit where it connects. It was charged only `eval`. `fetch` can stream instead.
- 6067131: The build writes the sandbox's runtime as JavaScript for Node, so each Electron host process skips Node's TypeScript stripper (about 11 MiB).
- 517bbe2: Electron apps that set `Buffer.poolSize`, such as VSCodium, open again under the sandbox.
- 821aa9e: An Electron app may build its windows as a class of its own on `BrowserWindow`, as Aonsoku does: the runtime sandbox refused the host's own setup of them.
- 799cd30: Claude Desktop 19.56994 opens: the sandbox knows an app's files that the app loads with its own loader. An app that hides its own output still says in the log why it didn't open.
- 7086c36: The runtime sandbox reports a package setting `Buffer.poolSize`, which every package shares, as `patchesShared`.
- ff69181: The runtime sandbox refuses what a package's policy doesn't grant: the use throws, and a variable not granted reads as unset. `DOMICILE_SANDBOX_REPORT_ONLY=1` only reports instead.
- 0802119: Sandboxed apps start faster: a compartment makes each host global the first time its code uses it.
- e4f75d5: The runtime sandbox checks `os.setPriority` as `native`: it lowers any process the user owns. A getter or setter a package defines on a checked built-in is called on the checked object, never the raw one.
- 1d11955: In the runtime sandbox, an async `fs` call on a missing file answers with the error instead of throwing it, and an array made of a host's array with `map` or `filter` is the package's own. `domicile dev` serves React and Vue shells again.
- 02eb7a0: Electron apps' main processes run on Node instead of Bun: Domicile ships Node 26 beside Bun (the builder stays on Bun). Apps get Node's own `module.registerHooks`, so an app's first start no longer reads every script it ships, and VSCodium's window opens about 0.25 s sooner. `net.fetch` reads `file:` URLs as Electron's does.
  
  `@domicile-desktop/sandbox/sandboxed-env`'s `nodeExecutable()` finds Node on PATH past the `node` that `bun run` puts first, which is Bun.
- 60ce9db: Code a package evaluates (`eval`, `Function`, a compartment it makes) is named as the package's own in a stack, so a `//# sourceURL` can no longer pass its uses off as another module's or a file outside the graph.
- ef00ec5: The sandbox's graphs leave out the modules of side-effect-free packages that nothing reads, such as zod's locales.
- 5118848: The sandbox lets go of the graph's copy of each module's program once the module is made: about 3 MiB less memory in an Electron app's main process.
- 8d80454: The security gate counts network and code-running calls off any object.
