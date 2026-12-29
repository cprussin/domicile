---
"@domicile-desktop/builder": minor
"@domicile-desktop/compositor": patch
"@domicile-desktop/engine": patch
"@domicile-desktop/host": patch
"@domicile-desktop/launch": minor
"@domicile-desktop/own-screen": patch
"@domicile-desktop/protocol": patch
"domicile": minor
---

Domicile checks who published a shell from npm as it installs and updates, by the signed record of its build. It names the project, says when nobody can tell, asks for the shell's name before it takes an update from someone else than before, and refuses one whose signature is wrong.
