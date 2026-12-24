---
"@domicile-desktop/app-settings": patch
"domicile": patch
---

Settings:

- Adding or removing a keymap keeps how keys repeat, and a keyboard that sets it takes a second keymap.
- A change on Profiles or Privacy writes only what it changes, so scriptlets a config turned off stay off, and the default filter lists stay the desktop's.
- A temporary change to the pointer theme of one mode is marked on its row, with **Reset**.
- Appearance leaves the pointer's temporary changes to Touchpad & mouse.
- The code editor shows the file's new text after an edit that was undone.
- A monitor plugged in while Displays is open is in the next new profile.
