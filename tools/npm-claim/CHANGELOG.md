# @domicile-desktop/npm-claim

## 0.0.1

### Patch Changes

- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `test/security/scripts/approve.sh` runs from a checkout without Nix.
- 55fe989: `npm-trust-env` makes `publish-packages.yml` in the `publish` environment each
  published package's only npm trusted publisher, and `NPM_OTP_COMMAND` lets
  the npm tools get one-time codes from a command instead of asking.
- 5350d6d: `npm-claim` names `publish-packages.yml` in the `publish` environment as the
  trusted publisher, so only main can publish to npm.
