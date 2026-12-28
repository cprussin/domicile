---
"domicile": patch
---

An Electron app's `session.setProxy` now gives its pages a proxy, as in
Electron, rather than failing, and `resolveProxy` says which one a page would
use. `closeAllConnections`, `clearHostResolverCache` and
`forceReloadProxyConfig` now do what they say.
