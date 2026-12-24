---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"domicile": minor
---

Extensions can move a tab into a window of its own (`windows.create({tabId})`, as Vimium's `W` and Detach Tab do) and between windows (`tabs.move` with a `windowId`), without reloading its page. `chrome.windows` and `chrome.tabs` events fire as in Chrome. A browser window's `extensionWindow` is the window an extension made for it, or `null`.
