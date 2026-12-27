---
"domicile": patch
---

On a laptop with an NVIDIA card beside an Intel or AMD one, the engine hides NVIDIA's Vulkan ICD so Chromium's Dawn GPU probe doesn't wipe Mesa's EGL context and crash the GPU process.
