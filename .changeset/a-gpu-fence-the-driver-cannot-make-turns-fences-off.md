---
"@domicile-desktop/engine": patch
"domicile": patch
---

A GPU fence the driver says it supports but cannot make, as on NVIDIA's
driver, turns GPU fences off, so the engine waits on the GPU instead: a window
and a screen cast never show a frame the GPU had not finished.
