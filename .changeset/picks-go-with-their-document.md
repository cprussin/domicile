---
"@domicile-desktop/engine": patch
"domicile": patch
"@domicile-desktop/sdk": patch
"@domicile-desktop/manganese-browser": patch
---

Elements picked in a browser window's page are dropped when it loads again at the same address, such as on a reload or a form that posts to its own page. A `<webview>` fires `domicile-document-change` (`WEBVIEW_DOCUMENT_CHANGE_EVENT`) when it shows a new document.
