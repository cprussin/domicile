---
"@domicile-desktop/engine": patch
---

Run `webFrame.executeJavaScript` in Electron preloads synchronously with `PromiseResultOption::kDoNotWait` and register the bootstrap's `settle` callback before invoking the preload script, so chained `await webFrame.executeJavaScript(...)` calls at `document_start` finish before the page's inline scripts parse (fixes Vesktop losing `window.localStorage` to Discord's startup script).
