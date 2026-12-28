---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-react": minor
"@domicile-desktop/manganese-address": minor
"@domicile-desktop/manganese-browser": minor
"@domicile-desktop/manganese-launcher": minor
"@domicile-desktop/manganese-window-management": minor
"@domicile-desktop/manganese": minor
"domicile": patch
---

The address bar and the launcher offer visited pages as the user types, by title or address, from the profile the page opens in. `browser.suggestPages(text, { profile })` finds them with Chrome's own ranking. A private window offers none. The address bar offered only pages its own window had shown, and lost a space typed as the bar redrew.
