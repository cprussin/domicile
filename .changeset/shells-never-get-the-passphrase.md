---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": major
"@domicile-desktop/sdk-react": minor
"@domicile-desktop/manganese": minor
"@domicile-desktop/manganese-lock": major
"@domicile-desktop/shell-simple": minor
"domicile": minor
---

The passphrase typed at a locked desktop goes straight to Domicile. Shells still draw the lock screen, but hear only how many keys are typed: draw from `session.passphraseLength` and `session.checkingPassphrase` on `passphrasechange` (React: `usePassphrase()`), and call `session.unlock()` with no argument to offer it. A lock screen that reads its own `<input>` no longer unlocks, and shortcuts with Ctrl, Alt or Meta do not reach a page while locked.

Ctrl+Alt+Delete locks the desktop, and no shell or app can answer it.
