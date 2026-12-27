---
"@domicile-desktop/engine": patch
---

Execute `webFrame.executeJavaScript` in Electron preloads synchronously, settle non-Promise results immediately (with the bootstrap's `settle` callback registered before invoking the preload script), and await returned Promises with `v8::Promise::Then`, so chained `await webFrame.executeJavaScript(...)` calls at `document_start` finish before the page's inline scripts parse without breaking Promise-returning calls (fixes Vesktop).
