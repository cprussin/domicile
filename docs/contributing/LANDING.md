# Landing pull requests

Keep pull requests small. The slowest checks run once for a group of them
instead of on every push:

- `Full tests` (`nix-build.yml`): the Nix builds and VM tests. `main`
  requires it.
- `guard` (`pinned-engine.yml`): the pinned engine draws a window, on the one
  runner that can.

## A small pull request

1. When its other checks are green, label it `ready to land`.
2. Group what is ready:

   ```sh
   .github/scripts/land-group.sh open
   ```

   This opens a "Land #1, #2" pull request with one commit for each, labels
   it `full tests` and takes `ready to land` off the ones in it. A pull request that is ready alone gets the label
   itself; squash it once `Full tests` passes.
3. When the group's checks are green, land it:

   ```sh
   .github/scripts/land-group.sh land 123
   ```

   This rebases it onto `main`, so each pull request stays its own commit, and
   closes the originals.

One group is open at a time. What becomes ready meanwhile goes in the next
one. Whoever opened the group lands it.

When a group fails, find the pull request at fault and fix it there. Close the
group, label the others `ready to land` again and open another.

## What lands by itself

Label it `full tests`, and squash it once `Full tests` passes:

- a pull request that needs a signature
- an engine change, or a batch of them
- the "Version packages" pull request

Renovate's pull requests and the official engine's pin get the label when they
are opened.
