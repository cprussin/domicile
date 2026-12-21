---
"domicile": patch
"@domicile-desktop/sandbox": patch
---

The runtime sandbox checks `os.setPriority` as `native`: it lowers any process the user owns.
