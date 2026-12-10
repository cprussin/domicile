# @domicile-desktop/npm-claim

## 0.0.1

### Patch Changes

- a24efc8: `npm-trust-env` asks the registry, not npm's cache, and waits up to 30 s for a
  new trusted publisher to show before giving up.
- d10c3db: `npm-claim`, `npm-claim-cleanup` and `npm-trust-env` log in and ask for npm one-time codes through the new shared `tools/auth`, and log in to npm again when its login ends partway through.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 55fe989: `npm-trust-env` makes `publish-packages.yml` in the `publish` environment each
  published package's only npm trusted publisher. Every npm tool asks for a
  one-time code once, uses it until npm turns it down, then asks for the next.
- 5350d6d: `npm-claim` names `publish-packages.yml` in the `publish` environment as the
  trusted publisher, so only main can publish to npm.
