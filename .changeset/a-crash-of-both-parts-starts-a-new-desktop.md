---
"@domicile-desktop/launch": patch
"domicile": patch
---

When the engine and the compositor both crash, a new desktop starts without first restarting each one several times. Closing the desktop while one of them restarts closes it. An engine that loses the graphics card after hours of use starts again even if the compositor had restarted in the last minute, instead of ending the session.
