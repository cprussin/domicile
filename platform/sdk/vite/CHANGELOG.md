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

- a2bf607: `domicile dev` keeps updating a page left open past 30 seconds, after an edit
  to its `.env`, and once an edit that broke its entry is fixed. A built shell finds
  the images and fonts its CSS names, loads modules with their own CSS late, and
  has a source map with the right lines. The builder takes packages from every
  dependency group, follows the imports Vite does, and rebuilds when a file a
  stylesheet or worker URL names changes.
  
  `Field`'s error no longer takes focus from its control, a disabled or
  read-only `Input` and `Textarea` can't be cleared, `Menu` takes mnemonics,
  `Switch` labels the `id` it is given, and `Autocomplete` takes a
  `defaultValue`.
- 2f9b6cf: A shell builds when it or a package it uses imports a Node built-in, or a
  module a Vite plugin makes up without a `\0` (`~icons/mdi/home`).
- 0a21903: The packages load in Node and type-check under TypeScript's `nodenext`: their
  imports name each file in full, and `sdk-vite` ships JavaScript. Vite and Vitest
  work under Node, not only Bun.
- cec6c62: `shellBuild` writes the module in ASCII, its bundled CSS included, so the engine holds a shell's source as one-byte text: half the memory (manganese: 12.6 → 7.1 MiB).
- 014cd90: A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- 7ec5e72: A shell starts faster and takes less memory: its build shares one copy of the packages' styling runtime, without the spacing scale's table. Closed popups and browser windows' address bars no longer render at each workspace switch.
- 40359a6: `shellBuild` leaves a stylesheet imported with `?url` in a file of its own, instead of applying it from the start and deleting the file its address names.
- Updated dependencies [b166eff]
- Updated dependencies [b204582]
- Updated dependencies [28da570]
- Updated dependencies [e8f1f41]
- Updated dependencies [014cd90]
- Updated dependencies [4809bee]
- Updated dependencies [0e036c0]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [79d8d48]
- Updated dependencies [786360e]
- Updated dependencies [1726356]
- Updated dependencies [014cd90]
- Updated dependencies [a600e5f]
- Updated dependencies [432551b]
- Updated dependencies [2a2328a]
- Updated dependencies [aaea8da]
- Updated dependencies [0e17f91]
- Updated dependencies [9e97085]
- Updated dependencies [e6e624b]
- Updated dependencies [965e277]
- Updated dependencies [07fbb13]
- Updated dependencies [8635664]
- Updated dependencies [962d6ae]
- Updated dependencies [2243710]
- Updated dependencies [71aa7cc]
- Updated dependencies [59fc4d9]
- Updated dependencies [2af23a9]
- Updated dependencies [014cd90]
- Updated dependencies [f10bcbf]
- Updated dependencies [c0ef8aa]
- Updated dependencies [6dd0c95]
- Updated dependencies [c76af17]
- Updated dependencies [d1859af]
- Updated dependencies [3415e55]
- Updated dependencies [7a54c77]
- Updated dependencies [b61deb5]
- Updated dependencies [8fa0909]
- Updated dependencies [dfd68de]
- Updated dependencies [2285afe]
- Updated dependencies [0dce021]
- Updated dependencies [e8f1f41]
- Updated dependencies [34f4903]
- Updated dependencies [b34ed91]
- Updated dependencies [fc566f5]
- Updated dependencies [c8a08d4]
- Updated dependencies [c0d8052]
- Updated dependencies [a5ed5c5]
- Updated dependencies [7e55522]
- Updated dependencies [2af23a9]
- Updated dependencies [f9a241c]
- Updated dependencies [2af23a9]
- Updated dependencies [90e1c93]
- Updated dependencies [0e521a4]
- Updated dependencies [0a21903]
- Updated dependencies [395b9ed]
- Updated dependencies [bd6ceb4]
- Updated dependencies [8fa0909]
- Updated dependencies [c9c4826]
- Updated dependencies [a2ee0c9]
- Updated dependencies [28da570]
- Updated dependencies [3838b39]
- Updated dependencies [80db3ab]
- Updated dependencies [86b0209]
- Updated dependencies [83d6c24]
- Updated dependencies [cb357cb]
- Updated dependencies [0317ce5]
- Updated dependencies [a1ac5d9]
- Updated dependencies [4521f7e]
- Updated dependencies [20fe2b7]
- Updated dependencies [c7b527c]
- Updated dependencies [40a7dab]
- Updated dependencies [e011b27]
- Updated dependencies [2c43780]
- Updated dependencies [78733ca]
- Updated dependencies [985afe5]
- Updated dependencies [ee26dd2]
- Updated dependencies [24f66a6]
- Updated dependencies [00a880a]
- Updated dependencies [7867395]
- Updated dependencies [44f5935]
- Updated dependencies [014cd90]
- Updated dependencies [ec55770]
- Updated dependencies [014cd90]
- Updated dependencies [014cd90]
- Updated dependencies [bf2bb87]
- Updated dependencies [a58dc45]
- Updated dependencies [56c09d7]
- Updated dependencies [082ddd7]
- Updated dependencies [343876f]
- Updated dependencies [330a48e]
- Updated dependencies [9e7b2b6]
- Updated dependencies [014cd90]
- Updated dependencies [91fdd54]
- Updated dependencies [2759ed8]
- Updated dependencies [bb1ebae]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [e1b32d7]
- Updated dependencies [c281842]
- Updated dependencies [dfd68de]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [d984e8c]
- Updated dependencies [abaae39]
- Updated dependencies [3e5a295]
- Updated dependencies [6dd0c95]
- Updated dependencies [737071c]
- Updated dependencies [014cd90]
- Updated dependencies [c62c1b2]
- Updated dependencies [2af23a9]
- Updated dependencies [8de878a]
- Updated dependencies [014cd90]
- Updated dependencies [5aa6c72]
- Updated dependencies [089b085]
- Updated dependencies [b977b8a]
- Updated dependencies [90e1c93]
- Updated dependencies [76a52f9]
- Updated dependencies [ada1d03]
- Updated dependencies [12b97e0]
- Updated dependencies [0f3235c]
- Updated dependencies [7839ab1]
- Updated dependencies [75e8028]
- Updated dependencies [7a54c77]
- Updated dependencies [e3d7275]
- Updated dependencies [014cd90]
- Updated dependencies [2af23a9]
- Updated dependencies [3e5e3ff]
- Updated dependencies [d844b7e]
- Updated dependencies [0d2c667]
- Updated dependencies [3cc9d3d]
- Updated dependencies [be671b8]
- Updated dependencies [68fe399]
- Updated dependencies [96b06ae]
- Updated dependencies [851be50]
- Updated dependencies [2af23a9]
- Updated dependencies [5360822]
- Updated dependencies [ebfa98f]
- Updated dependencies [55d3d53]
- Updated dependencies [cd7e775]
- Updated dependencies [014cd90]
- Updated dependencies [a584760]
- Updated dependencies [aecbd9d]
- Updated dependencies [3d00b21]
- Updated dependencies [cc0a855]
- Updated dependencies [4c5811c]
- Updated dependencies [d529513]
- Updated dependencies [836230d]
  - @domicile-desktop/sdk@4.0.0
