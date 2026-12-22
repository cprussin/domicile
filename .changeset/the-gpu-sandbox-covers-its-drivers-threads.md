---
"@domicile-desktop/engine": patch
"domicile": patch
---

The GPU process keeps its seccomp filter when the graphics driver has threads of its own, as AMD's does.
