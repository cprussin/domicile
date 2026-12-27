---
"domicile": patch
---

An Electron app's pages can now use WebHID, WebUSB and Web Serial. Its
`select-hid-device`, `select-usb-device` and `select-serial-port` listeners pick
the device, which stays with that app, and its `setDevicePermissionHandler`
decides whether a page may use one.
