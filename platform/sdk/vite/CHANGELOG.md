# @domicile-desktop/sdk-vite

## 1.0.0

### Major Changes

- 9045d2a: `shellBuild` moved from `@domicile-desktop/component-library/vite-shell` to the
  new `@domicile-desktop/sdk-vite` package, so the component library holds only
  UI. The shells, apps and builder import it from there, and `shell-simple` uses
  it instead of its own copy of the CSS plugin.

### Minor Changes

- a1ac5d9: `shellBuild` writes `policies.json` beside the module: each bundled module's
  package and what that package may use. A module no package owns fails the
  build. `@domicile-desktop/sdk/policy-schema` builds the schema of a package's `policy` from the caller's zod.

### Patch Changes

- cec6c62: `shellBuild` writes the module in ASCII, its bundled CSS included, so the engine holds a shell's source as one-byte text: half the memory (manganese: 12.6 → 7.1 MiB).
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- Updated dependencies [90e1c93]
- Updated dependencies [8fa0909]
- Updated dependencies [cc0a855]
- Updated dependencies [8635664]
- Updated dependencies [395b9ed]
- Updated dependencies [83d6c24]
- Updated dependencies [c0d8052]
- Updated dependencies [2243710]
- Updated dependencies [3838b39]
- Updated dependencies [8de878a]
- Updated dependencies [e1b32d7]
- Updated dependencies [2a2328a]
- Updated dependencies [3415e55]
- Updated dependencies [0317ce5]
- Updated dependencies [abaae39]
- Updated dependencies [4521f7e]
- Updated dependencies [a600e5f]
- Updated dependencies [bf2bb87]
- Updated dependencies [836230d]
- Updated dependencies [2285afe]
- Updated dependencies [3cc9d3d]
- Updated dependencies [ebfa98f]
- Updated dependencies [e8f1f41]
- Updated dependencies [343876f]
- Updated dependencies [0e17f91]
- Updated dependencies [330a48e]
- Updated dependencies [f9a241c]
- Updated dependencies [4809bee]
- Updated dependencies [96b06ae]
- Updated dependencies [0f3235c]
- Updated dependencies [c9c4826]
- Updated dependencies [79d8d48]
- Updated dependencies [2c43780]
- Updated dependencies [aecbd9d]
- Updated dependencies [7867395]
- Updated dependencies [ec55770]
- Updated dependencies [56c09d7]
- Updated dependencies [3e5a295]
- Updated dependencies [71aa7cc]
- Updated dependencies [cb357cb]
- Updated dependencies [2759ed8]
- Updated dependencies [1726356]
- Updated dependencies [aaea8da]
- Updated dependencies [fc566f5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [9e97085]
- Updated dependencies [ee26dd2]
- Updated dependencies [d529513]
- Updated dependencies [b166eff]
- Updated dependencies [be671b8]
- Updated dependencies [432551b]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [c8a08d4]
- Updated dependencies [7e55522]
- Updated dependencies [28da570]
- Updated dependencies [962d6ae]
- Updated dependencies [8fa0909]
- Updated dependencies [55d3d53]
- Updated dependencies [bd6ceb4]
- Updated dependencies [a584760]
- Updated dependencies [b61deb5]
- Updated dependencies [28da570]
- Updated dependencies [40a7dab]
- Updated dependencies [082ddd7]
- Updated dependencies [90e1c93]
- Updated dependencies [8fa0909]
- Updated dependencies [c62c1b2]
- Updated dependencies [e8f1f41]
- Updated dependencies [59fc4d9]
- Updated dependencies [6dd0c95]
- Updated dependencies [e011b27]
- Updated dependencies [12b97e0]
- Updated dependencies [68fe399]
- Updated dependencies [34f4903]
- Updated dependencies [a5ed5c5]
- Updated dependencies [44f5935]
- Updated dependencies [91fdd54]
- Updated dependencies [86b0209]
- Updated dependencies [00a880a]
- Updated dependencies [c76af17]
- Updated dependencies [78733ca]
- Updated dependencies [24f66a6]
- Updated dependencies [089b085]
- Updated dependencies [8fa0909]
- Updated dependencies [75e8028]
- Updated dependencies [786360e]
- Updated dependencies [c0ef8aa]
- Updated dependencies [d984e8c]
- Updated dependencies [6dd0c95]
- Updated dependencies [c7b527c]
- Updated dependencies [7839ab1]
  - @domicile-desktop/sdk@4.0.0
