# @domicile-desktop/test-ci-workflows

## 0.0.4

### Patch Changes

- 97f5237: Tests that apt-install.sh repairs a dpkg that a timeout interrupted before it tries again.
- a99ba23: Tests that engine-cancel-stale.yml keeps the runs for the branch's head as it is now, not the push event's head, so two quick pushes never cancel the newest engine build.
- 06ef56d: Checks that every workflow line installing Playwright's apt packages runs right after `apt-sources.sh`, which writes the Ubuntu source some runners boot without.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 3415e55: The default `browser.scriptlet_resources` is `ublock-origin-resources-1.77.4`, uBlock Origin 1.77.4's scriptlets with those that need a trusted list kept, carrying `permission` `1`.
- ae93bd1: Tests that a compile slot's yield waits for the waiter that took the flock to write its holder note, so the slot is never held by nobody anyone can name.
- ca48ddd: Tests that a heartbeat `touch` still running when a `noisy` command ends cannot recreate its registration, so a measurement never waits on noise that has stopped.
- 987c8af: The engine's checks run it on flake.lock's glibc: `.#full` sets `NIX_LD`, and Chromium's nix-shell takes flake.lock's nixpkgs, not the host's flake registry.
- 2309366: Test land-group.sh, which lands small pull requests together, and that the Nix and VM tests run only on a pull request labeled `full tests`
- 23c24f1: A security gate run judges against main as it is when it starts, and waits for one runner fewer.
- ec04edf: The npm packages are built in a job that holds no keys, and published from one that runs no dependency's code.
- 7774893: A STUN server that refuses a binding request is logged as a warning, not an error. The engine can now patch deps Chromium checks out on its own, such as WebRTC, from `platform/core/engine/deps/`.
- 10de811: Write back skips runs that were skipped, and the security gate runs on a comment only when it holds a signature, so neither takes a runner for nothing.
- 860c38b: Guards and docs-media take their `nixpkgs#` tools from flake.lock, not the host's flake registry.
- c8d3f6e: Tests that apt-install.sh writes the release's Ubuntu archive source when the runner's `ubuntu.sources` is empty, and keeps the image's own source otherwise.
- 14cda5b: The jobs that hold CI's app key run no dependency's code: versioning and the Electron surface refresh do that in a job without keys.
- cbfa4d1: Manganese's browser UI moves out of `@domicile-desktop/manganese-window-management` into the new `@domicile-desktop/manganese-browser`: the address bar, menus, find bar, zoom, site permissions and the hooks that read a `<webview>`'s page state. `manganese-window-management/browser/AppMenuBar` and `manganese-window-management/browser/browser-command` are `manganese-browser/AppMenuBar` and `manganese-browser/browser-command`.
- 84663d6: The security gate judges a pull request once it is labeled `ready to land`, `full tests` or `ready to sign`, not on every push before that.
- 4eadfc0: The compile-slot handover test waits for the waiter to log each holder instead of sleeping, so a slow runner no longer fails it.
- 3faed3b: Run the egress box's test in a network of its own, so a browser another package is testing with doesn't lose what it is loading.
- 2ac436e: `@domicile-desktop/sdk-react` has the helpers that were in `@domicile-desktop/manganese-host`, which is gone: `use-shell-options`, `use-requests`, `use-named-icons`, `followed-icon-theme`, `watch-host`, `use-provided` and `superseded`. JSX types for `<app>` and `<webview>` are `@domicile-desktop/sdk-react/elements`. `useProvided` throws `<what> was not provided`, and `useDomicile` and `useAppDomicile` use it.
- f4bac71: Check that the "Version packages" pull request and Nix-only changes start no CI they can't affect
- 38cc865: The publishing check fails when a published package lacks a file it exports, as `@domicile-desktop/system-media` lacked its `dist/`.
- 0cb35a6: An engine is published and pinned only as the series of the commit that built it.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.

## 0.0.3

### Patch Changes

- 27376e2: After main's engine release builds at a new Chromium pin, it copies its built tree over the other tree on the build machine, so the next run there starts warm instead of rebuilding Chromium for hours. The copy shares disk blocks and skips any tree in use.
- 65f5ebc: Prebuilt engines and the newest `stable` packages are published in `cprussin/domicile-builds`, and builds older than a week are pruned, so watching `cprussin/domicile` notifies only of real releases.
- a83a6ec: The docs have release notes: Domicile's for shell and app authors at `/docs/release-notes`, and manganese's for its users at `/docs/manganese/release-notes`, back to 1.0.0. The user guide gains an Electron apps page and a Profiles section, and the home and manganese pages point to the new features. A release refuses to run until both pages have a dated entry for its versions.
- 2353b7b: The builds prune deletes releases by id, so drafts that share a tag name no longer stop it.
- 8a16098: The Site workflow only moves `site` forward, which its ruleset requires: new picks go on top, and a release is merged in.
- 8c467d9: A Chromium tree copied after a pin roll now starts warm: the copy carries the build tool's saved state over to its own path, so its first build takes minutes instead of re-running every step.
- 5fe0d76: A pull request's engine run is no longer canceled as stale when the branch moves only outside the engine's paths, such as the docs media bot's retake commit. That run builds the same engine, and canceling it restarted a cold compile hours in.
- 09be8b7: Text fields in pages, web apps and Electron apps check spelling, in American English unless the config's `spellcheck.languages` says otherwise. The dictionaries ship with the engine and are never downloaded. A context menu event over a misspelled word carries `misspelledWord`, `spellingSuggestions` and `replaceMisspelling()`, and runs `add-to-dictionary`; manganese puts the suggestions at the top of the field's menu.
- 501a4b1: The flake serves Domicile from a binary cache at `https://packages.domicile-desktop.com/nix`, filled for each commit `stable` moves to, so `nix run` and configs pinned to `stable` download Domicile instead of building it.
- 9795aef: An engine build that finds the Chromium tree at its pin held now waits for it rather than taking a tree at another pin and rebuilding Chromium from scratch. It still takes the other tree once its wait runs out, or when another run is already waiting.

## 0.0.2

### Patch Changes

- 6865a84: The tests of the CI workflows and `.github/scripts` move from `scripts/` into the `ci` package and run in its `test:shell`.
- da62acc: `distro/` and `distro-checks` merge into `packages/distro`. Files every distribution installs (session, launchers, portal, systemd targets, D-Bus service) move from `nix/` to `share/`; `nix/` keeps only the Nix modules.
- ae139f0: `check-runner --jobs N` runs checks at once; a `# check-runner: alone` check runs by itself after the rest. The CI checks run 4 at once.
