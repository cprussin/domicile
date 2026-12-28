// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ACCESSIBILITY_BUS_WATCH_H_
#define COMPONENTS_DOMICILE_BROWSER_ACCESSIBILITY_BUS_WATCH_H_

#include "base/functional/callback_forward.h"

namespace dbus {
class Bus;
}  // namespace dbus

namespace domicile {

// Runs `turned_on` each time AT-SPI asks apps to join its accessibility bus
// (`IsEnabled`), and once if it already does: a screen reader turns it on as it
// starts. Chromium asks only as its first window opens, so a screen reader
// started later would hear nothing.
//
// `session_bus` is watched until it shuts down. Called on its origin thread.
void WatchAccessibilityBus(dbus::Bus& session_bus,
                           base::RepeatingClosure turned_on);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ACCESSIBILITY_BUS_WATCH_H_
