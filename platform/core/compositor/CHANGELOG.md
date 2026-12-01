# @domicile-desktop/compositor

## 0.0.1

### Patch Changes

- 31c0162: A window or menu moved to another screen is told it entered the new screen before it is told it left the old one, so it is never on no screen.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
