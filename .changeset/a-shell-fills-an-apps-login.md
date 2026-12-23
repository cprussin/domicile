---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"domicile": minor
---

A shell can fill an app's login from the user's password manager:

- `windows.loginForm(appId)` and `windows.fillLogin(appId, login)` find and fill the login form of a GTK or Qt app.
- A `<webview>`'s `loginForm()` and `fillLogin(login)` do the same for an Electron app or a page.
- A `<webview>`'s `askForLogin(request)` shows a login form for the password manager's extension to fill, and answers what it filled.
