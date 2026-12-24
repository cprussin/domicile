---
"@domicile-desktop/engine": patch
"domicile": patch
---

Undocking no longer logs `Failed to commit properties for page flip` as an error (now a Displays debug line): it was the GPU turning off an unplugged monitor's planes, which the kernel refuses and the next step does anyway.
