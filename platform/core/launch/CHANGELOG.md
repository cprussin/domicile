# @domicile-desktop/launch

## 0.0.1

### Patch Changes

- de7ae7b: `domicile logs` and `domicile export-logs` read the journal's `domicile-miracast` and `domicile-cli` lines too.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
