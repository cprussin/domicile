---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app gets Electron's behavior where it closed, hung or saw an error:

- A permission, `webRequest`, `login` or certificate callback given `null` or another value that isn't a boolean is read as Electron reads it.
- A page's request fails when its `protocol` handler answers with no response, or its path has a stray `%`.
- `session.fetch` drops a cookie the engine refuses and gives the response, and keeps a redirected response's cookies for the site it came from.
- `net.request` with `redirect: "manual"` follows a redirect when the app calls `followRedirect()`, and otherwise fails.
- `net.isOnline()` answers when a network link goes away or the bonding module is loaded.
- A message sent to a utility process as it dies is dropped.
