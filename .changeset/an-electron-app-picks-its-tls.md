---
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app's `session.setSSLConfig` holds its connections to the TLS versions and ciphers it picks, in place of throwing.
