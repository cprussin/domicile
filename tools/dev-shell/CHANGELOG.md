# @domicile-desktop/dev-shell

## 0.0.4

### Patch Changes

- 1df1e0c: A release run again after a stopped upload lists the new version in the pacman repository, and a package that could not be copied stops it. `distro/binaries.sh` and `dev-shell` use the programs they just built when Cargo's configuration names another target directory, and `dev-shell` told to stop during its build starts no desktop.
- 9045d2a: `shellBuild` moved from `@domicile-desktop/component-library/vite-shell` to the
  new `@domicile-desktop/sdk-vite` package, so the component library holds only
  UI. The shells, apps and builder import it from there, and `shell-simple` uses
  it instead of its own copy of the CSS plugin.

## 0.0.3

### Patch Changes

- 6fb2e4f: `dev-shell.sh` no longer exits at startup with "no shell at …/shell.js": the watcher keeps the existing build while it rebuilds.

## 0.0.2

### Patch Changes

- 3757596: Manganese ships its CSS prebuilt, and the shell builder runs no Panda step: it only transpiles and bundles. Style custom bar items with a CSS import.
- b1041f8: The last package-specific scripts leave `scripts/`: `dev-shell` becomes a package the shells' `start:dev` runs, docs media capture moves into the site, `update-engine-release.sh` and the IDL check into the engine, and `smoke-compositor.sh` into the e2e harness.
