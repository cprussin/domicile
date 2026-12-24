---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron window with Node.js in its page no longer crashes as its preload uses `import()` or `import.meta`, as Signal's does, or as it closes with a file watch open, as Joplin's does.
