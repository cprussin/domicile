// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

// //services' PowerSaveBlocker, against services that come and go. Its own
// tests are in //services, which this repository does not build.

#include "services/device/wake_lock/power_save_blocker/power_save_blocker.h"

#include <stdint.h>

#include <map>
#include <memory>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/run_loop.h"
#include "base/strings/string_number_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "base/test/task_environment.h"
#include "dbus/bus.h"
#include "dbus/message.h"
#include "dbus/mock_bus.h"
#include "dbus/mock_object_proxy.h"
#include "dbus/object_path.h"
#include "services/device/public/mojom/wake_lock.mojom.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::_;
using ::testing::NiceMock;
using ::testing::Return;

// What a service was sent, such as "Inhibit" or "UnInhibit 1".
using Sent = std::vector<std::string>;

constexpr char kBus[] = "org.freedesktop.DBus";
constexpr char kGnome[] = "org.gnome.SessionManager";
constexpr char kScreenSaver[] = "org.freedesktop.ScreenSaver";

class PowerSaveBlockerRenewalsTest : public testing::Test {
 protected:
  PowerSaveBlockerRenewalsTest() {
    device::PowerSaveBlocker::SetBusForTesting(bus_);
    ON_CALL(*bus_, ListenForServiceOwnerChange(_, _))
        .WillByDefault(
            [this](std::string_view name,
                   const dbus::Bus::ServiceOwnerChangeCallback& callback) {
              owners_[std::string(name)] = callback;
            });
    ON_CALL(*bus_, UnlistenForServiceOwnerChange(_, _))
        .WillByDefault(
            [this](std::string_view name,
                   const dbus::Bus::ServiceOwnerChangeCallback& callback) {
              owners_.erase(std::string(name));
            });
    ON_CALL(*bus_, GetObjectProxy(_, _))
        .WillByDefault(
            [this](std::string_view name, const dbus::ObjectPath& path) {
              return Proxy(std::string(name), path);
            });
  }

  ~PowerSaveBlockerRenewalsTest() override {
    Release();
    device::PowerSaveBlocker::SetBusForTesting(nullptr);
  }

  void Block() {
    blocker_ = std::make_unique<device::PowerSaveBlocker>(
        device::mojom::WakeLockType::kPreventDisplaySleep,
        device::mojom::WakeLockReason::kOther, "test",
        base::SequencedTaskRunner::GetCurrentDefault());
    base::RunLoop().RunUntilIdle();
  }

  void Release() {
    blocker_.reset();
    base::RunLoop().RunUntilIdle();
  }

  // Gives `name` a new owner, or none, and says so where it is listened for.
  void SetOwner(const std::string& name, const std::string& owner) {
    up_[name] = !owner.empty();
    const auto listening = owners_.find(name);
    if (listening != owners_.end()) {
      const dbus::Bus::ServiceOwnerChangeCallback callback = listening->second;
      callback.Run(owner);
    }
  }

  // Answers the oldest unanswered Inhibit, as the owner with the unique name
  // `from`.
  void AnswerInhibit(const std::string& from, uint32_t cookie) {
    ASSERT_FALSE(asks_.empty());
    dbus::ObjectProxy::ResponseCallback ask = std::move(asks_.front());
    asks_.erase(asks_.begin());
    auto response = dbus::Response::CreateEmpty();
    ASSERT_TRUE(response->SetSender(from));
    dbus::MessageWriter(response.get()).AppendUint32(cookie);
    std::move(ask).Run(response.get());
  }

  Sent Take(const std::string& name) { return std::exchange(sent_[name], {}); }

  bool Watching() const { return !owners_.empty(); }

  // Whether it was still watching as it sent the last UnInhibit.
  bool watching_at_release_ = false;

 private:
  dbus::ObjectProxy* Proxy(const std::string& name,
                           const dbus::ObjectPath& path) {
    scoped_refptr<dbus::MockObjectProxy>& proxy = proxies_[name];
    if (!proxy) {
      proxy = base::MakeRefCounted<NiceMock<dbus::MockObjectProxy>>(
          bus_.get(), name, path);
      ON_CALL(*proxy, CallMethod(_, _, _))
          .WillByDefault([this, name](
                             dbus::MethodCall* call, int,
                             dbus::ObjectProxy::ResponseCallback callback) {
            Call(name, call, std::move(callback));
          });
    }
    return proxy.get();
  }

  void Call(const std::string& name,
            dbus::MethodCall* call,
            dbus::ObjectProxy::ResponseCallback callback) {
    dbus::MessageReader reader(call);
    if (name == kBus) {
      std::string asked;
      ASSERT_EQ(call->GetMember(), "NameHasOwner");
      ASSERT_TRUE(reader.PopString(&asked));
      auto response = dbus::Response::CreateEmpty();
      dbus::MessageWriter(response.get()).AppendBool(up_[asked]);
      std::move(callback).Run(response.get());
    } else if (call->GetMember() == "Inhibit") {
      sent_[name].push_back("Inhibit");
      asks_.push_back(std::move(callback));
    } else {
      uint32_t cookie = 0;
      ASSERT_TRUE(reader.PopUint32(&cookie));
      watching_at_release_ = Watching();
      sent_[name].push_back(call->GetMember() + " " +
                            base::NumberToString(cookie));
    }
  }

  base::test::TaskEnvironment task_environment_{
      base::test::TaskEnvironment::MainThreadType::UI};
  scoped_refptr<dbus::MockBus> bus_ =
      base::MakeRefCounted<NiceMock<dbus::MockBus>>(dbus::Bus::Options());
  std::map<std::string, scoped_refptr<dbus::MockObjectProxy>> proxies_;
  std::map<std::string, dbus::Bus::ServiceOwnerChangeCallback> owners_;
  std::map<std::string, bool> up_;
  std::map<std::string, Sent> sent_;
  std::vector<dbus::ObjectProxy::ResponseCallback> asks_;
  std::unique_ptr<device::PowerSaveBlocker> blocker_;
};

TEST_F(PowerSaveBlockerRenewalsTest, ANewScreenSaverIsAskedAgain) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  AnswerInhibit(":1.1", 7);
  EXPECT_EQ(Take(kScreenSaver), Sent{"Inhibit"});

  SetOwner(kScreenSaver, "");
  EXPECT_EQ(Take(kScreenSaver), Sent());
  SetOwner(kScreenSaver, ":1.2");
  EXPECT_EQ(Take(kScreenSaver), Sent{"Inhibit"});
  AnswerInhibit(":1.2", 3);

  Release();
  EXPECT_EQ(Take(":1.1"), Sent());
  EXPECT_EQ(Take(":1.2"), Sent{"UnInhibit 3"});
  EXPECT_FALSE(watching_at_release_);
  EXPECT_FALSE(Watching());
}

TEST_F(PowerSaveBlockerRenewalsTest, AScreenSaverThatStartsLaterIsAsked) {
  Block();
  EXPECT_EQ(Take(kScreenSaver), Sent());

  SetOwner(kScreenSaver, ":1.1");

  EXPECT_EQ(Take(kScreenSaver), Sent{"Inhibit"});
}

// A bus that restarts gives its unique names out again, so the next screen
// saver can have the last one's.
TEST_F(PowerSaveBlockerRenewalsTest, AReleaseWithNoScreenSaverSendsNothing) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  AnswerInhibit(":1.1", 1);
  SetOwner(kScreenSaver, "");
  Take(kScreenSaver);

  Release();
  SetOwner(kScreenSaver, ":1.1");

  EXPECT_EQ(Take(kScreenSaver), Sent());
  EXPECT_EQ(Take(":1.1"), Sent());
}

TEST_F(PowerSaveBlockerRenewalsTest,
       ABlockReleasedWhileItIsRenewedIsReleasedOnceAnswered) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  AnswerInhibit(":1.1", 1);
  SetOwner(kScreenSaver, "");
  SetOwner(kScreenSaver, ":1.2");

  Release();
  EXPECT_EQ(Take(":1.2"), Sent());
  AnswerInhibit(":1.2", 4);

  EXPECT_EQ(Take(":1.2"), Sent{"UnInhibit 4"});
}

// The first ask reached the new screen saver before the bus said it was new.
TEST_F(PowerSaveBlockerRenewalsTest, OneBlockIsHeldWhenTwoAreAnswered) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  SetOwner(kScreenSaver, ":1.2");
  EXPECT_EQ(Take(kScreenSaver), (Sent{"Inhibit", "Inhibit"}));

  AnswerInhibit(":1.2", 1);
  EXPECT_EQ(Take(":1.2"), Sent{"UnInhibit 1"});
  AnswerInhibit(":1.2", 2);
  EXPECT_EQ(Take(":1.2"), Sent());

  Release();
  EXPECT_EQ(Take(":1.2"), Sent{"UnInhibit 2"});
}

// A second desk takes the name from one that still runs, and exits.
TEST_F(PowerSaveBlockerRenewalsTest, AReplacedScreenSaverIsToldToLetGo) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  AnswerInhibit(":1.1", 1);

  SetOwner(kScreenSaver, ":1.2");
  EXPECT_EQ(Take(":1.1"), Sent{"UnInhibit 1"});
  AnswerInhibit(":1.2", 1);

  SetOwner(kScreenSaver, ":1.1");
  EXPECT_EQ(Take(":1.2"), Sent{"UnInhibit 1"});
  AnswerInhibit(":1.1", 2);

  Release();
  EXPECT_EQ(Take(":1.1"), Sent{"UnInhibit 2"});
}

// Both number their cookies from one.
TEST_F(PowerSaveBlockerRenewalsTest,
       ALateAnswerFromAReplacedScreenSaverIsReleasedThere) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  SetOwner(kScreenSaver, ":1.2");
  Take(kScreenSaver);

  AnswerInhibit(":1.1", 1);
  AnswerInhibit(":1.2", 1);

  EXPECT_EQ(Take(kScreenSaver), Sent());
  EXPECT_EQ(Take(":1.1"), Sent{"UnInhibit 1"});
  EXPECT_EQ(Take(":1.2"), Sent());
}

TEST_F(PowerSaveBlockerRenewalsTest, TheScreenSaverTakesOverFromGnome) {
  SetOwner(kGnome, ":1.1");
  SetOwner(kScreenSaver, ":1.2");
  Block();
  AnswerInhibit(":1.1", 5);
  EXPECT_EQ(Take(kGnome), Sent{"Inhibit"});
  EXPECT_EQ(Take(kScreenSaver), Sent());

  SetOwner(kGnome, "");

  EXPECT_EQ(Take(":1.1"), Sent());
  EXPECT_EQ(Take(kScreenSaver), Sent{"Inhibit"});
}

TEST_F(PowerSaveBlockerRenewalsTest, ABlockThatIsHeldIsNotAskedForTwice) {
  SetOwner(kScreenSaver, ":1.1");
  Block();
  AnswerInhibit(":1.1", 1);

  SetOwner(kGnome, ":1.2");

  EXPECT_EQ(Take(kGnome), Sent());
}

}  // namespace
}  // namespace domicile
