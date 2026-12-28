---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"@domicile-desktop/manganese-browser": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/manganese": minor
"domicile": patch
---

What is typed after an extension's address bar keyword (`chrome.omnibox`) goes to the extension, which suggests and takes it on Enter. A `<webview>` lists the keywords with `extensionKeywords()` and hands the text over with `suggestFromExtension()`, `enterToExtension()` and `stopTypingToExtension()`. It was an ordinary search.
