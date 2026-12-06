# @domicile-desktop/test-security

## 0.0.1

### Patch Changes

- 10baab5: `approve` logs gh in to GitHub when it isn't, through `tools/auth`, which the gate now holds for a signature.
- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
