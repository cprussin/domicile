---
"@domicile-desktop/app-host-electron": minor
"@domicile-desktop/engine": minor
"domicile": minor
---

An Electron app's sandboxed window with `nodeIntegrationInSubFrames`, or a `<webview nodeintegrationinsubframes>`, runs its preload in its page's frames too. Their IPC reaches the app with the frame as its `senderFrame`, and `event.reply`, `frame.send` and `sendToFrame`, a `<webview>`'s too, answer there.
