// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/accessibility_bus_watch.h"

#include <memory>
#include <string>
#include <utility>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/test/bind.h"
#include "dbus/bus.h"
#include "dbus/message.h"
#include "dbus/mock_bus.h"
#include "dbus/mock_object_proxy.h"
#include "dbus/object_path.h"
#include "dbus/object_proxy.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

constexpr char kStatus[] = "org.a11y.Status";

// Watches a bus launcher, which says `enabled` when asked.
class AccessibilityBusWatchTest : public testing::Test {
 protected:
  void Watch(bool enabled) {
    EXPECT_CALL(*bus_, GetObjectProxy)
        .WillOnce(testing::Return(launcher_.get()));
    EXPECT_CALL(*launcher_, ConnectToSignal)
        .WillOnce([&](const std::string& interface, const std::string& signal,
                      dbus::ObjectProxy::SignalCallback heard,
                      dbus::ObjectProxy::OnConnectedCallback connected) {
          heard_ = std::move(heard);
          std::move(connected).Run(interface, signal, /*success=*/true);
        });
    EXPECT_CALL(*launcher_, CallMethodWithErrorResponse)
        .WillOnce([&](dbus::MethodCall*, int,
                      dbus::ObjectProxy::ResponseOrErrorCallback answer) {
          const std::unique_ptr<dbus::Response> response =
              dbus::Response::CreateEmpty();
          dbus::MessageWriter(response.get()).AppendVariantOfBool(enabled);
          std::move(answer).Run(response.get(), nullptr);
        });
    WatchAccessibilityBus(*bus_, base::BindLambdaForTesting([&] { ++times_; }));
  }

  // The launcher says property `name` of `interface` is `value`.
  void Change(const std::string& interface,
              const std::string& name,
              bool value) {
    dbus::Signal signal("org.freedesktop.DBus.Properties", "PropertiesChanged");
    dbus::MessageWriter writer(&signal);
    writer.AppendString(interface);
    dbus::MessageWriter properties(nullptr);
    dbus::MessageWriter property(nullptr);
    writer.OpenArray("{sv}", &properties);
    properties.OpenDictEntry(&property);
    property.AppendString(name);
    property.AppendVariantOfBool(value);
    properties.CloseContainer(&property);
    writer.CloseContainer(&properties);
    heard_.Run(&signal);
  }

  int times() const { return times_; }

 private:
  const scoped_refptr<dbus::MockBus> bus_ =
      base::MakeRefCounted<testing::NiceMock<dbus::MockBus>>(
          dbus::Bus::Options());
  const scoped_refptr<dbus::MockObjectProxy> launcher_ =
      base::MakeRefCounted<testing::NiceMock<dbus::MockObjectProxy>>(
          bus_.get(),
          "org.a11y.Bus",
          dbus::ObjectPath("/org/a11y/bus"));
  dbus::ObjectProxy::SignalCallback heard_;
  int times_ = 0;
};

TEST_F(AccessibilityBusWatchTest, AScreenReaderTurnedOnLaterIsHeard) {
  Watch(/*enabled=*/false);
  EXPECT_EQ(times(), 0);

  Change(kStatus, "ScreenReaderEnabled", true);
  Change("org.example.Other", "IsEnabled", true);
  EXPECT_EQ(times(), 0);

  Change(kStatus, "IsEnabled", true);
  EXPECT_EQ(times(), 1);

  Change(kStatus, "IsEnabled", false);
  EXPECT_EQ(times(), 1);
}

TEST_F(AccessibilityBusWatchTest, AScreenReaderAlreadyOnIsHeard) {
  Watch(/*enabled=*/true);
  EXPECT_EQ(times(), 1);
}

}  // namespace
}  // namespace domicile
