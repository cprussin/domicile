---
"@domicile-desktop/app-host-electron": patch
---

Have VS Code's webview protocol handler pass `data.value.buffer` instead of `data.value.buffer.buffer` to `new Response`, so Node 26's 64 KiB `Buffer` pool does not corrupt `service-worker.js` or `fake.html`.
