# @domicile-desktop/system-network

## 2.0.0

### Major Changes

- 9e97085: `files.watchDevices(subsystems)` hears the kernel's device changes (netlink
  uevents, and link changes for `net`). The hardware and network-interface
  watches reread `/sys` only on a change instead of every 5-10 seconds.
  `sdk-react`'s `watchPresence` is replaced by `followDevices`;
  `watchInterfaces` no longer takes an interval.
- 9e26adc: `watch_devices` for `net` also hears global addresses and the IPv4 default
  route added or removed.
  `watchAddresses` rereads on those instead of every 5 seconds, and no longer
  takes an interval.

### Minor Changes

- bce811e: `@domicile-desktop/system-network/across-locks` exports `watchAcrossLocks`, so a shell on another framework than React can start its network watches again when the desktop unlocks.

### Patch Changes

- 9049d89: A network's sign-in page opens privately, without the cookies of your browser profile, and only from an `http` or `https` address.
- 6c0f9be: The Wi-Fi panel keeps a password being typed when the network's strongest access point changes, or when an access point, saved network or address goes away while it is read. Each `WifiNetwork` has an `id` that stays the same while it is in range.
- 71aa7cc: `@domicile-desktop/react` is `@domicile-desktop/sdk-react` and
  `@domicile-desktop/component-library` is
  `@domicile-desktop/sdk-component-library`: import and depend on them by those
  names. The SDK's directory is `platform/sdk/core`, and `electron-host`'s package is
  `@domicile-desktop/app-host-electron`.
- 59fc4d9: `perDesktop` and the followed icon theme (`sharedIconTheme`, `followIconTheme`) are not React, so they move from `@domicile-desktop/sdk-react` to `@domicile-desktop/sdk`: import them from `@domicile-desktop/sdk/per-desktop` and `@domicile-desktop/sdk/followed-icon-theme`.
- 0079f93: A wrong Wi-Fi password says the network couldn't be joined and is asked for again on machines with NetworkManager, where it was saved and tried each time.
- 6c0f9be: On NetworkManager, a WPA3-only network joins with a new password, and an Enhanced Open network joins without asking for one.
- 7ae736c: On iwd, `Wifi.connection` and a network's `connected` are set once the network is joined, not while it is being joined.
- 6c0f9be: Network interfaces show with the `bonding` kernel module loaded, and addresses show with a default route through several devices.
- e5bdc59: A captive portal check gives each try 15 seconds, so a name lookup can wait out a dead nameserver, and manganese repeats a check that got no answer, backing off to a minute, instead of giving up on the network.
- 0a21903: The packages load in Node and type-check under TypeScript's `nodenext`: their
  imports name each file in full, and `sdk-vite` ships JavaScript. Vite and Vitest
  work under Node, not only Bun.
- 83d6c24: `@domicile-desktop/sdk/desktop/dbus-properties`: `allProperties` reads a D-Bus object's properties with `Properties.GetAll` and parses them, and `variant` reads a `v` as its value. The network and Bluetooth packages use them in place of their own copies.
- e9f60a5: - The Wi-Fi sign-in page opens when you rejoin a network while the desktop is locked, with NetworkManager.
  - A network that blocks the sign-in check, as some offices' do, no longer opens a sign-in page each time you join it.
  - The Wi-Fi panel loads while you're connected through iwd with a Wi-Fi card that doesn't report its speed.
  - A phone sharing its connection over USB shows as connected, instead of "No cable".
  - A Bluetooth device you're pairing appears once in the Bluetooth panel, instead of under both Connected and Nearby.
- 4521f7e: The security gate counts a store onto an object another file can reach as the network when what it stores could be a method taken off an element, since that file can call it there. The code it flagged now keeps that state in private fields, closures or fresh copies instead, with no change in behavior, and the SDK's `WatchState` holds a watch's listening and whether it stopped.
- 7ae736c: On NetworkManager, `Wifi.connection` and a network's `connected` are set once the network is joined, not while it is being joined.
- 56c09d7: The repository's packages are grouped by purpose (`platform/`, `shells/`,
  `apps/`, `tools/`, `examples/`) instead of all sitting in `packages/`.
  Package names are unchanged; each manifest's `repository.directory` follows.
- dfd68de: The icon theme, windows' and menus' icons and Miracast TVs are read again when the desktop unlocks. A page loaded while locked kept `hicolor` icons and listed no TVs until a reload, and a TV list that changed while locked stayed empty.
  
  `watchAcrossLocks` is in `@domicile-desktop/sdk/desktop/session`; `@domicile-desktop/system-network/across-locks` still exports it. `followIconTheme` and `miracastCast` also take the desktop's `session`.
- 78df226: A phone tethered over USB shows as connected, and a Wi-Fi connection that has
  received nothing yet no longer fails to read.
- 6c0f9be: A read of the network that throws, such as one taken as iwd adds a network, is logged and the watch goes on; it stopped until the panel was opened again. Changes heard during a read cause one more read, not one each, so the Wi-Fi panel keeps up with a scan.
- 737071c: Bluetooth and the network no longer show what a service that crashed last said, and are read again, with the battery and the light sensor, once it is back. Wi-Fi shows once NetworkManager or iwd starts, however late. `matchService` hears a D-Bus service's signals, and it stopping and starting.
- b2984a2: A window's own listeners pass on what their callbacks need rather than the event, the history app listens for keys on the document, and a timer is given a written arrow rather than a callback passed in, so the security gate can follow each.
- 57f46ee: `watchNetwork` looks again when NetworkManager, iwd or wpa_supplicant starts. With none running yet, as at login, it waited for NetworkManager only.
- 4c5811c: A failure the shell or the SDK logs says why in the journal, where it said `[object Object]`.
- 123d966: `readInterfaces` and `watchInterfaces` leave out a cellular modem, instead of listing it as a wired port.
- Updated dependencies [b166eff]
- Updated dependencies [b204582]
- Updated dependencies [28da570]
- Updated dependencies [e8f1f41]
- Updated dependencies [014cd90]
- Updated dependencies [4809bee]
- Updated dependencies [0e036c0]
- Updated dependencies [014cd90]
- Updated dependencies [8fa0909]
- Updated dependencies [a2bf607]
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
- Updated dependencies [c7b527c]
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
- Updated dependencies [9e97085]
- Updated dependencies [91fdd54]
- Updated dependencies [2759ed8]
- Updated dependencies [bb1ebae]
- Updated dependencies [8fa0909]
- Updated dependencies [8fa0909]
- Updated dependencies [e1b32d7]
- Updated dependencies [c281842]
- Updated dependencies [dfd68de]
- Updated dependencies [2ac436e]
- Updated dependencies [785ce77]
- Updated dependencies [d1cd0a1]
- Updated dependencies [d984e8c]
- Updated dependencies [abaae39]
- Updated dependencies [afdb44a]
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
- Updated dependencies [d1cd0a1]
- Updated dependencies [12b97e0]
- Updated dependencies [b2984a2]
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
  - @domicile-desktop/sdk-react@1.0.0

## 1.2.0

### Minor Changes

- bcb180a: Saved Wi-Fi networks: `Wifi.saved` lists every network NetworkManager or iwd remembers, and `setWifiAutoJoin` and `forgetWifi` change them. The network panel opens them on a page of their own.

### Patch Changes

- Updated dependencies [7680c50]
- Updated dependencies [9478a19]
- Updated dependencies [87ac040]
- Updated dependencies [394ecc7]
- Updated dependencies [8f74f44]
- Updated dependencies [d3978bb]
- Updated dependencies [2794947]
- Updated dependencies [0e71fa1]
- Updated dependencies [f5fbd04]
- Updated dependencies [4acd3cd]
- Updated dependencies [d0fbc5b]
- Updated dependencies [03dcccf]
- Updated dependencies [996cc29]
- Updated dependencies [5ef4689]
- Updated dependencies [3e37020]
- Updated dependencies [2a1913f]
- Updated dependencies [cd75f9a]
- Updated dependencies [d2a68f5]
- Updated dependencies [c454256]
- Updated dependencies [09a3ad4]
- Updated dependencies [3bdac3b]
- Updated dependencies [f268f2d]
- Updated dependencies [fb07c3f]
- Updated dependencies [24b88fb]
- Updated dependencies [81215c5]
- Updated dependencies [d566f68]
- Updated dependencies [86c57d9]
- Updated dependencies [057faa5]
- Updated dependencies [51a769e]
- Updated dependencies [52e71af]
- Updated dependencies [5a70826]
- Updated dependencies [5c11ddc]
- Updated dependencies [8c477cc]
- Updated dependencies [382819f]
- Updated dependencies [befeb71]
- Updated dependencies [4a4f057]
- Updated dependencies [ebfad4b]
- Updated dependencies [5a896a8]
- Updated dependencies [69247ca]
- Updated dependencies [94e5909]
- Updated dependencies [bc8db8f]
- Updated dependencies [e821d1f]
- Updated dependencies [46d7737]
- Updated dependencies [8ff882e]
- Updated dependencies [0a4d218]
- Updated dependencies [9c805c4]
- Updated dependencies [9bd54ab]
- Updated dependencies [a2cab16]
- Updated dependencies [d6373e3]
- Updated dependencies [09be8b7]
- Updated dependencies [da632d6]
- Updated dependencies [85ad296]
- Updated dependencies [539ce11]
- Updated dependencies [e4f3394]
- Updated dependencies [e7b707c]
- Updated dependencies [8a2777f]
- Updated dependencies [756c1bd]
- Updated dependencies [133ce8a]
- Updated dependencies [b95da52]
- Updated dependencies [9478a19]
- Updated dependencies [a85afe8]
- Updated dependencies [25522ef]
- Updated dependencies [19cc2c5]
- Updated dependencies [a5ade39]
- Updated dependencies [5315b06]
- Updated dependencies [6e41263]
- Updated dependencies [dec9fc2]
- Updated dependencies [6aad1fa]
  - @domicile-desktop/sdk@3.0.0
  - @domicile-desktop/react@0.2.0

## 1.1.2

### Patch Changes

- Updated dependencies [c664ef4]
- Updated dependencies [1af639c]
- Updated dependencies [eba7d0d]
- Updated dependencies [af7415e]
- Updated dependencies [bb1e4cb]
- Updated dependencies [d69b2f4]
- Updated dependencies [8eaae53]
- Updated dependencies [f592184]
- Updated dependencies [18413ff]
- Updated dependencies [69fe0d8]
- Updated dependencies [a354497]
- Updated dependencies [9246b97]
- Updated dependencies [cdb3534]
  - @domicile-desktop/sdk@2.2.0
  - @domicile-desktop/react@0.1.2

## 1.1.1

### Patch Changes

- Updated dependencies [fdad979]
  - @domicile-desktop/sdk@2.1.0
  - @domicile-desktop/react@0.1.1

## 1.1.0

### Minor Changes

- 558794b: The network item stays on the bar after a lock and when the network service fails, hiding only on a machine with no network hardware. It shows a cable that iwd or wpa_supplicant cannot report, and its panel lists each wired port with its speed, addresses and gateway. `system-network` adds `interfaces`: the hardware from `/sys/class/net` and addresses from `ip`, which the compositor's wrapper now puts on `PATH`.
- 1f1775a: The `system-*` libraries take `desktop(domicile)` instead of `system(domicile)`, and call its `files`, `processes` and `dbus` namespaces. Their host types are renamed to match: `NetworkSystem` is `NetworkDesktop`, `WifiSystem` is `WifiDesktop`, `InterfaceSystem` is `InterfaceDesktop`, `AudioSystem` is `AudioDesktop` and `SysfsSystem` is `SysfsDesktop`.
- 599d60f: Make IPv6 addresses in the network panel easier to read.
  
  - `system-network`: `Addressing` splits `addresses` into `ipv4` and `ipv6`, and leaves out temporary IPv6 addresses.
  - `component-library`: `DetailList` takes an `address` option that wraps a value only between its colon-separated groups and grays its prefix length.
  - `manganese-bar-module-network`: the details show IPv4 and IPv6 addresses on their own rows, as addresses.
- 1971d87: React hooks for system state. Each `system-*` package has a `/react` with hooks and one watch per desktop: `useBattery`, `useBluetooth`, `useNetwork`, `useWifi`, `useAudio` and more. `@domicile-desktop/react` gains the shared watches (`sharedWatch`, `perDesktop`, `useSharedWatch`, `useDeskWatch`, `watchPresence`). manganese-host's `domicile-context`, `per-host`, `shared-watch`, `useSharedWatch` and `watch-presence` move there, and manganese uses `<DomicileProvider>`.

### Patch Changes

- ab2d2f0: The engine hands `Shell` the typed `Domicile` and an app's `main` the `AppDomicile`, built by the SDK's layer, which the engine bundles. Shells and apps no longer call `desktop()`/`appDesktop()`. The SDK drops `system()`, the portal watch helpers and `./appearance` from its public API; use the `Domicile` namespaces.
- 57b5b1f: A watch's and a D-Bus match's `items` are `Listened<T>`: `Listened.Heard(item)`, or `Listened.Missed()` after a compositor restart, when changes in between were not heard. The battery, Bluetooth, network, tray menu and icon theme readers read again then.
- 59b63cd: The network panel shows the Wi-Fi connection's addresses and gateway with every backend, lists each address on its own line at a fixed width so IPv6 addresses don't widen it, and leaves out deprecated IPv6 addresses.
- 3146073: Each package asks for the bun and Node its workspace does: `engines` is `bun >=1.4.2`, `node >=24`.
- d9f5353: `stat` reports `realPath`, the path with every link resolved, so two paths to one file compare equal. The file dialog uses it to list a user folder once when a link leads a second one to it.
- Updated dependencies [fe90bca]
- Updated dependencies [3980a9a]
- Updated dependencies [66d220b]
- Updated dependencies [d3a65c5]
- Updated dependencies [eca2588]
- Updated dependencies [22844b3]
- Updated dependencies [c03a44b]
- Updated dependencies [9fe15f8]
- Updated dependencies [40f5af3]
- Updated dependencies [ab2d2f0]
- Updated dependencies [17064a7]
- Updated dependencies [a88ce23]
- Updated dependencies [ecd3fba]
- Updated dependencies [0e8c788]
- Updated dependencies [62a671f]
- Updated dependencies [56e1c22]
- Updated dependencies [98d378e]
- Updated dependencies [e42226f]
- Updated dependencies [35b8470]
- Updated dependencies [6730912]
- Updated dependencies [2a87739]
- Updated dependencies [a999398]
- Updated dependencies [9d4a876]
- Updated dependencies [44d0983]
- Updated dependencies [57b5b1f]
- Updated dependencies [b2c6fd5]
- Updated dependencies [93f015d]
- Updated dependencies [b85d9bb]
- Updated dependencies [01b9340]
- Updated dependencies [fccc784]
- Updated dependencies [2bf4b18]
- Updated dependencies [3146073]
- Updated dependencies [bbf849b]
- Updated dependencies [3bb9bd5]
- Updated dependencies [c15ba93]
- Updated dependencies [2fe5852]
- Updated dependencies [52a1d65]
- Updated dependencies [3e5b976]
- Updated dependencies [ae7874c]
- Updated dependencies [75799a0]
- Updated dependencies [2430e48]
- Updated dependencies [9fd298a]
- Updated dependencies [b1041f8]
- Updated dependencies [20a1fc5]
- Updated dependencies [ee63a45]
- Updated dependencies [66bfb0d]
- Updated dependencies [d9f5353]
- Updated dependencies [1971d87]
- Updated dependencies [6c3db42]
- Updated dependencies [9c89f16]
- Updated dependencies [ca86667]
- Updated dependencies [0c58b28]
- Updated dependencies [ee1cc17]
- Updated dependencies [eb6b52a]
  - @domicile-desktop/sdk@2.0.0
  - @domicile-desktop/react@0.1.0

## 1.0.0

### Major Changes

- 2056529: The first release.

### Patch Changes

- Updated dependencies [2056529]
  - @domicile-desktop/sdk@1.0.0
