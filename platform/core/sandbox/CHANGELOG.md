# @domicile-desktop/sandbox

## 0.1.0

### Minor Changes

- cc7a7f1: The Electron app host and the builder run each package's code in its own SES compartment, with JavaScript's built-ins frozen, from a module graph compiled when the distro is built. The security gate reads `ses` and `Compartment` as `eval`.
- b61deb5: The runtime sandbox gives each file of Domicile's packages, and each dependency, its own compartment, and reports each use (environment variable, program, network, code from a string or native code) its policy doesn't grant. A policy's `dependencies` grants a dependency what it may use; the security gate reads it as a policy change.

### Patch Changes

- 517bbe2: Electron apps that set `Buffer.poolSize`, such as VSCodium, open again under the sandbox.
- a5ed5c5: A package policy can hold the code lists `exposesHost`, `loadsCode`, `native`, `patchesShared` and `reflection`, beside `eval`. The security gate reads them, and the runtime sandbox grants each what it grants `eval`, until a later change files uses under them.
