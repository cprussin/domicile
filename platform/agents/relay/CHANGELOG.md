# @domicile-desktop/relay

## 0.0.1

### Patch Changes

- a171099: The relay no longer hangs up on a desk that accepts a connection the moment it is asked.
- 3edf7c5: The relay can't open connections of its own or start programs once it listens.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
