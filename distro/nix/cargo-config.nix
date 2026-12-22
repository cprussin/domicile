# A cargo `config.toml` that takes every dependency in `Cargo.lock` from the
# store, for a build outside Nix that must not download them:
# `.github/scripts/cargo-from-the-store.sh`.
{ pkgs }:
let
  vendor = pkgs.rustPlatform.importCargoLock (import ./cargo-lock.nix);
in
pkgs.runCommand "domicile-cargo-config" { } ''
  substitute ${vendor}/.cargo/config.toml "$out" \
    --replace-fail '"cargo-vendor-dir"' '"${vendor}"'
''
