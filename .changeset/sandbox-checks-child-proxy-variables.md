---
"domicile": patch
"@domicile-desktop/sandbox": patch
---

The runtime sandbox checks a proxy variable (`HTTP_PROXY` and the like) in a started program's environment as endpoint `{}`, as it does one set in `process.env`.
