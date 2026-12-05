# @domicile-desktop/test-security

## 0.0.1

### Patch Changes

- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
- 10baab5: `approve` logs gh in to GitHub when it isn't, through `tools/auth`, which the gate now holds for a signature.
