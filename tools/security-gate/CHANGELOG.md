# @domicile-desktop/test-security

## 0.0.1

### Patch Changes

- 02eb7a0: Electron apps' main processes run on Node instead of Bun: Domicile ships Node 26 beside Bun (the builder stays on Bun). Apps get Node's own `module.registerHooks`, so an app's first start no longer reads every script it ships, and VSCodium's window opens about 0.25 s sooner. `net.fetch` reads `file:` URLs as Electron's does.
  
  `@domicile-desktop/sandbox/sandboxed-env`'s `nodeExecutable()` finds Node on PATH past the `node` that `bun run` puts first, which is Bun.
- 41c1af2: The gate reads a Rust write to the process's environment, and a start's environment set by a name it can't pin or one that picks what the program runs.
- 1c9b83e: The gate holds a new origin in a `package.json`'s `domicile.origins`, which a shell's page may load from, and reads a file renamed to `package.json` as a new one.
- 84663d6: The security gate judges a pull request once it is labeled `ready to land`, `full tests` or `ready to sign`, not on every push before that.
- 92978ea: The security gate counts a Rust module or `include!` that builds a test, example or fixture file (whose uses it does not count) into shipped code, such as `mod tests;` without `#[cfg(test)]`.
- 42da16f: The security gate counts an import or `require` of a file named like Rust, C++ or GN as `loadsCode`: Bun runs it as a script, which the gate never read.
- c651039: The security gate files each code use under its own policy list: code loaded from a place it can't follow under `loadsCode`, host power handed on under `exposesHost`, native code and the raw process under `native`, writes to what every file shares under `patchesShared`, and prototype, constructor and stack-frame reads under `reflection`. Only code run from a string stays under `eval`.
- 0ee381c: The gate holds changes to what builds, signs and installs packages, to which pages reach an engine interface, and to the engine files and switches that decide who may use its power.
- 82edd8c: The gate judges an engine patch's brackets by hunk, with its context, so a hunk that stops partway through a call is no longer held.
- c974911: The gate reads the engine's own system sockets and DNS lookups (`socket(AF_INET, …)`, `getaddrinfo`) as network use.
- 13bf014: The gate reads the addresses CSS loads (`url()`, `@import`, `image-set()`), escapes decoded, in style sheets, HTML a script writes and CSS in script strings, and names schemeless addresses as endpoints.
- ab56db7: The gate reads a GN line an engine patch adds inside a list or expression with what opens it, so a `"G=getenv",` added to an unseen `defines = [` list is held.
- abbd208: The gate reads a Rust path with comments or spaces between its segments, and environment writes in code the grammar can't read.
- 47bda85: The gate counts a service worker's `paymentManager` and a navigator taken off the window by key as network.
- edb048b: The gate counts the SDK's `browser` imported under another name, or handed on whole, as network.
- 98fa899: The gate reads PipeWire's module loads, SPA library and config keys as native code, and its remote key as network.
- 9c97e5f: The security gate holds a new place that writes a file, in the Rust and TypeScript a desktop runs, and fails when run from a subfolder, where it read nothing
- 836230d: The security gate now bundles the engine's `domicile_layer.js` from the SDK's sources itself, with main's copy of the SDK's generator (which the gate now holds), and refuses the change unless the checked-in file matches. It no longer trusts a test the pull request could change. The SDK's config types are read like any other code, so the SDK's policy lists the default block-list addresses they name.
- c5d9e4c: The gate counts any use of libc's `environ` from Rust as a write to the environment too.
- 9e6d7e1: Approve doesn't ask for a signature it already has.
- 9e97085: The gate reads code in HTML (handlers, scripts, `javascript:` addresses), script elements, worklets and HTML or attribute setters handed on as `eval`.
- d1e8fb2: The gate counts `fetchLater`, `WebTransport`, `WebSocketStream`, `PresentationRequest`, `caches` and the host's `fetchWithCookies` as network.
- 533b165: The gate reads C and Objective-C files as C++, counts `#embed` and what C reads otherwise than C++, and holds an engine file no reader parses.
- e75cf92: The gate reads `<(T)as Tr>::new`, a qualified self type whose const argument compares, and `Command::<>::new` where the grammar gives up.
- 146164a: The security gate no longer holds the engine's guards and tests, which run only on crux's sandbox runners. It holds `platform/core/engine/build/`, the scripts crux's trusted runners and the release job run (applying the patch series, pinning a release). The DRM probe and docs media capture run on the sandbox too.
- 0acdbad: The security gate counts a browser timer handed on under another name (`setTimeout.bind(null, code)`, `const t = setTimeout`, `(0, setTimeout)(code)`, `[code].forEach(setTimeout)`, `const { setTimeout: t } = window`), or the global object handed on whole (`const w = window`, `{ ...window }`), as `eval`: no reader sees what it is given.
- 43f2e05: The security gate no longer holds `exports`, `main` or `module` entries that only point at plain files of the package's own, none named as a host hand-off.
- 23c24f1: A security gate run judges against main as it is when it starts, and waits for one runner fewer.
- 08df1db: The security gate reads a property descriptor's last `value`, counts one it can't pin (a spread, a built key, an accessor of the descriptor's own) as unknown, and reads what an arrow getter returns as what it stores.
- 76f0955: The security gate counts Rust compiled from a file it does not read as Rust (`include!("x.png")`, `#[path = "x.txt"]`, or an attribute a macro builds) as code a policy must list.
- 10baab5: `approve` logs gh in to GitHub when it isn't, through `tools/auth`, which the gate now holds for a signature.
- b84cbc6: The gate holds a library new to a package, and counts D-Bus calls that start programs, requests made through another package, and calls to our own functions that start the program they are given.
- 6bb03dd: The security gate refuses an engine patch that adds hidden text in an encoded body (quoted-printable, base64), and counts every character Unicode lets a renderer show as nothing (Default_Ignorable_Code_Point) as hidden text.
- 7d94afe: The gate counts importing a test, example or website package under any alias bun.lock installs it under.
- fc90fe6: The gate reads every changed file whatever its name or size, and a renamed file whole: one moved to a path other rules read, or any moved `package.json`, counts as new there, and both ends of a move between two held paths are held.
- acae5cd: The security gate counts a timer given anything but a surely-a-function value (`setTimeout(code)`, `setTimeout("a" + b)`) as `eval`: a browser runs it as code.
- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.
- d0326b4: A security gate check already waiting for a runner keeps its place in line when main moves.
- e16e7dc: The security gate counts Rust name lookups and memory made runnable, and holds engine lines that download, call a D-Bus service, write a file, or read cookies. It also holds test code added to a build target that may ship it, and a Nix download known only by its hash
- 7e162da: `approve` signs several pull requests in one run, opens with the risks each held file carries and the facts from its diff, and shows the description last as the author's claim.
- 44397c0: `approve` loads a large pull request about ten times faster, fetching the files it reads at once, and shows what it is doing while you wait.
- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- 861b751: `approve` tells a conflict with main apart from a failure by the gate checks' exit code, not by their words: a crash whose trace quoted the conflict message was reported as "doesn't merge cleanly". A failure now shows its last lines.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
- b60c599: Electron apps' main processes run on the engine's Node (`chrome` with `ELECTRON_RUN_AS_NODE=1`), as on Electron: Domicile no longer ships a Node of its own.
- cbf4fda: The security gate holds `distro/nix/engine.nix` and `platform/core/engine/engine-pin.nix`, which pick and unpack the engine `stable` ships. `stable` and the packages also check that `engine-official.nix` is exactly the pin of engine-release.yml's release for the tree's own series, so an unsigned change to the pin can no longer ship another tarball.
- 39602f9: The gate reads raw system calls (`libc::syscall`, C++ `syscall`) by their number, and follows `extern crate … as …` aliases.
- bc01c34: The security gate holds a change to the Chromium pin that doesn't raise CHROMIUM_VERSION, or a pin not written as comments and one commit id.
- af30d19: The gate holds an engine patch line removal that opens or closes a comment or string, or ends in a splice, so a later patch can't uncomment code an earlier one hid.
- 7f07978: The gate counts shipped Rust code naming a test crate, and holds a `[[bin]]` built from a test file.
- 315e15b: The gate counts shipped engine code that includes or builds a file it doesn't count, such as a test's.
- 7921612: The security gate counts a C++ `#include` of a file it does not read as C++ (`#include "logo.png"`, a path a macro gives) as native code a policy must list.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- dba2a3f: The gate reads a trap's name built from literal pieces (`"__pro" + "to__"`, a template, `.concat`, `.join`, `.slice` and other pure string steps) as if spelled.
- 945e633: `approve` shows the pull request's description first, marked unverified, and a shorter summary of what you're signing.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
- 91fdd54: A program started without an environment of its own counts as reading every variable (`env` `{}`), as the runtime sandbox will count it. The Electron runtime starts its desktop programs from one file, and the policies list each start that inherits the environment.
- 84d50e3: The gate counts browser APIs that fetch an address they are handed as network: notifications with icons, payment requests, federated sign-in and a service worker's windows.
- 7b0a5d9: The gate counts an attribute hidden from its C++ reader by a macro, a comment, a string or an unusual spelling or place.
- ecdad6f: The security gate counts a file's own binding named like a trap (`prototype`, `caller`) where it is bound, not at every read.
- ef20e27: The gate reads glib's and gio's environment reads and program starts, and GStreamer pipelines or elements made by name, and holds the screen recorder's code.
- f0003d7: The gate's test expects a moved manifest to be held for its scripts.
- 8d80454: The security gate counts network and code-running calls off any object.
- f9ab47a: The security gate no longer holds its own Markdown (`tools/security-gate/**/*.md`): nothing runs it, and edits next to a held hunk kept voiding signatures.
- afba1f5: After main moves, the security gate no longer posts a failure judged before a newer signature: the signature's own run posts its verdict, so a slow runner queue can't flip a signed pull request back to failing.
- ee80074: The gate refuses host power handed on anywhere but the Electron host's host-hand-offs.ts and the sandbox's host-globals.ts, which do only that, whatever a policy lists. It now also reads the global object, a loader, or a built-in module's member by an unpinned key handed on as host power, follows a local name for a built-in module's object to a write through it, follows a loader through more members or a bind, counts an import of either anywhere but its fixed callers by any specifier ending in its name, and holds changes to those files, their callers, the files they hand host objects to, and the configs that could alias an import of one.
- b2984a2: The gate reads another window as the global object: `top`, `parent`, `frames` (also `frames[0]`) and `opener` where a file binds none of them, a frame's `contentWindow` and a document's `defaultView` (also by a built or computed key, through `Reflect.get` or a descriptor, or destructured), `documentPictureInPicture.window`, what `open()` or `documentPictureInPicture.requestWindow()` returns, `open` taken as a value, and a listener's event's `view`, `source`, `currentTarget`, `target` and `srcElement` on any window's listener however it is added or set (a `<body>`'s window handlers among them), also destructured, as a React event's `nativeEvent` or as the legacy `event`, and its `composedPath()` where the window may leave it; a page element's listener, followed through the file, has the window as its event's `view`. An event's window getter taken off its prototype counts too. Their members read as the global object's, and handing one on is host power, as is a listener the reader can't resolve (spread into its adder, a getter, or a window's that reads its own `this`), the window's `addEventListener` taken as a value, a window's event handed to code outside the file, or a timer's callback that isn't a written function, which runs with the window as `this`.
