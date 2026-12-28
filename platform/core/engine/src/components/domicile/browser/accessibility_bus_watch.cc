// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/accessibility_bus_watch.h"

#include <string>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "dbus/bus.h"
#include "dbus/message.h"
#include "dbus/object_path.h"
#include "dbus/object_proxy.h"
#include "dbus/property.h"

namespace domicile {
namespace {

constexpr char kService[] = "org.a11y.Bus";
constexpr char kPath[] = "/org/a11y/bus";
constexpr char kStatus[] = "org.a11y.Status";
constexpr char kEnabled[] = "IsEnabled";

// A PropertiesChanged of the bus launcher's.
void Changed(const base::RepeatingClosure& turned_on, dbus::Signal* signal) {
  dbus::MessageReader reader(signal);
  std::string interface;
  dbus::MessageReader properties(nullptr);
  if (!reader.PopString(&interface) || interface != kStatus ||
      !reader.PopArray(&properties)) {
    return;
  }
  while (properties.HasMoreData()) {
    dbus::MessageReader property(nullptr);
    std::string name;
    bool enabled = false;
    if (!properties.PopDictEntry(&property) || !property.PopString(&name)) {
      return;
    }
    if (name == kEnabled && property.PopVariantOfBool(&enabled) && enabled) {
      turned_on.Run();
    }
  }
}

}  // namespace

void WatchAccessibilityBus(dbus::Bus& session_bus,
                           base::RepeatingClosure turned_on) {
  dbus::ObjectProxy* const launcher =
      session_bus.GetObjectProxy(kService, dbus::ObjectPath(kPath));
  // Asked once the signal is heard, so no change falls between.
  auto ask = [](scoped_refptr<dbus::ObjectProxy> launcher,
                base::RepeatingClosure turned_on, const std::string&,
                const std::string&, bool connected) {
    LOG_IF(WARNING, !connected)
        << "domicile: AT-SPI's status can't be watched, so a screen reader "
           "turned on from now on hears nothing of the desktop.";
    dbus::MethodCall get(dbus::kPropertiesInterface, dbus::kPropertiesGet);
    dbus::MessageWriter writer(&get);
    writer.AppendString(kStatus);
    writer.AppendString(kEnabled);
    launcher->CallMethodWithErrorResponse(
        &get, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
        base::BindOnce(
            [](base::RepeatingClosure turned_on, dbus::Response* response,
               dbus::ErrorResponse*) {
              // No answer where AT-SPI isn't installed.
              bool enabled = false;
              if (response &&
                  dbus::MessageReader(response).PopVariantOfBool(&enabled) &&
                  enabled) {
                turned_on.Run();
              }
            },
            std::move(turned_on)));
  };
  launcher->ConnectToSignal(
      dbus::kPropertiesInterface, dbus::kPropertiesChanged,
      base::BindRepeating(&Changed, turned_on),
      base::BindOnce(ask, base::WrapRefCounted(launcher), turned_on));
}

}  // namespace domicile
