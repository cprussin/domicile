// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_DEVICE_CHOOSER_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_DEVICE_CHOOSER_H_

namespace domicile {

// Device choosers for WebHID, WebUSB, Web Serial and Web Bluetooth, answered
// by the shell, or on Domicile's own screen when the shell may not answer.
//
// Chrome draws a chooser as a bubble anchored to a browser window. A <webview>
// guest has no browser window, so the page was given no device. This sets
// Chrome's override (patch 0110) to ask the guest's element through
// DeviceRequested (see components/domicile/mojom/web_view_guest.mojom).
// Chrome's controllers still list the devices and grant the one picked.
//
// An Electron app's page asks its app for a HID, USB or serial device, never
// the shell. What the app picks stays with its session (ElectronDevicePicks):
// Chrome's delegates ask for it here (patch 0464), in place of the profile's
// own permissions.
//
// A page outside any guest gets no device, and Web Bluetooth's scanning
// prompt is refused, as before.
//
// Called once from StartDesk, before any guest exists.
void UseTheShellForDeviceChoosers();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_DEVICE_CHOOSER_H_
