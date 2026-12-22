---
"@domicile-desktop/engine": minor
"@domicile-desktop/sdk": minor
"domicile": minor
---

A shell can label a page's links and controls for the keyboard, as Vimium
does. `browser.hintTargets(id)` lists those a press would reach, in the page's
iframes and shadow trees too, and `browser.pressTarget(id, ref, { newWindow })`
presses one as the user's own click does.
