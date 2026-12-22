---
"@domicile-desktop/engine": patch
"domicile": patch
---

The desktop starts up to a second sooner on machines whose graphics driver keeps a thread of its own, such as AMD's. The GPU process waited that second for the thread to leave.
