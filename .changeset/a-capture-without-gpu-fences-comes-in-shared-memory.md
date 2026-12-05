---
"@domicile-desktop/engine": patch
"domicile": patch
---

A screen capture on a GPU without fences, as on NVIDIA's driver, comes in
shared memory, so a cast never shows a frame the GPU had not finished.
