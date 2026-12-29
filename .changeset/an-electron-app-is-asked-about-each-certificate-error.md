---
"domicile": patch
---

An Electron app now decides about its pages' certificate errors alone, as in
Electron. Its `certificate-error` listener is asked at every connection, not once
for each site, and a page it refused has no "Continue anyway".
