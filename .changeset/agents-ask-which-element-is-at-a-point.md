---
"@domicile-desktop/engine": minor
---

`domicile devtools` sends `DOM.getNodeForLocation`, so an agent asks which
element is at a point in a browser window's page and gets its backend node id.
A private window is refused, as for every `devtools` method.
