# @domicile-desktop/test-security

## 0.0.1

### Patch Changes

- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- ee80074: The gate refuses host power handed on anywhere but the Electron host's host-hand-offs.ts and the sandbox's host-globals.ts, which do only that, whatever a policy lists. It now also reads the global object, a loader, or a built-in module's member by an unpinned key handed on as host power, follows a local name for a built-in module's object to a write through it, follows a loader through more members or a bind, counts an import of either anywhere but its fixed callers by any specifier ending in its name, and holds changes to those files, their callers, the files they hand host objects to, and the configs that could alias an import of one.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
- 10baab5: `approve` logs gh in to GitHub when it isn't, through `tools/auth`, which the gate now holds for a signature.
- ecdad6f: The security gate counts a file's own binding named like a trap (`prototype`, `caller`) where it is bound, not at every read.
- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 08df1db: The security gate reads a property descriptor's last `value`, counts one it can't pin (a spread, a built key, an accessor of the descriptor's own) as unknown, and reads what an arrow getter returns as what it stores.
- c651039: The security gate files each code use under its own policy list: code loaded from a place it can't follow under `loadsCode`, host power handed on under `exposesHost`, native code and the raw process under `native`, writes to what every file shares under `patchesShared`, and prototype, constructor and stack-frame reads under `reflection`. Only code run from a string stays under `eval`.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.
