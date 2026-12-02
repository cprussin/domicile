# @domicile-desktop/launch

## 0.0.1

### Patch Changes

- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- de7ae7b: `domicile logs` and `domicile export-logs` read the journal's `domicile-miracast` and `domicile-cli` lines too.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
