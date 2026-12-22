---
"@domicile-desktop/engine": patch
"domicile": patch
---

When an Electron app's page or window goes, its unanswered `invoke` and `sendSync` calls end with it instead of staying in memory until the app exits. A window that closes also takes its permission, sign-in and certificate questions with it.
