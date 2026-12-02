# @domicile-desktop/compositor

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.

### Patch Changes

- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 31c0162: A window or menu moved to another screen is told it entered the new screen before it is told it left the old one, so it is never on no screen.
- 19a6863: A release build no longer reads the development switches that cast a window or monitor without the screen-sharing portal (`DOMICILE_CAST_*`) or probe what the engine draws (`DOMICILE_SPIKE_*`). They still work in a debug build.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
