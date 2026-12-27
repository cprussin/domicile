// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/bus_service_renewals.h"

#include <memory>
#include <string>
#include <utility>
#include <vector>

#include "base/callback_list.h"
#include "base/memory/scoped_refptr.h"
#include "base/test/bind.h"
#include "dbus/bus.h"
#include "dbus/mock_bus.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::_;
using ::testing::SaveArg;

using Heard = std::vector<std::string>;

constexpr char kName[] = "org.example.Service";

class BusServiceRenewalsTest : public testing::Test {
 protected:
  BusServiceRenewalsTest() {
    EXPECT_CALL(*bus_, ListenForServiceOwnerChange(kName, _))
        .WillOnce(SaveArg<1>(&owner_));
    service_ = std::make_unique<BusServiceRenewals>(bus_, kName);
    renewed_ = service_->renewals().Hold(base::BindLambdaForTesting(
        [this] { heard_.push_back("renew"); }));
    lost_ = service_->renewals().WhenLost(base::BindLambdaForTesting([this] {
      heard_.push_back(service_->gone() ? "gone" : "replaced");
    }));
  }

  Heard Take() { return std::exchange(heard_, {}); }

  scoped_refptr<dbus::MockBus> bus_ =
      base::MakeRefCounted<dbus::MockBus>(dbus::Bus::Options());
  dbus::Bus::ServiceOwnerChangeCallback owner_;
  std::unique_ptr<BusServiceRenewals> service_;
  base::CallbackListSubscription renewed_;
  base::CallbackListSubscription lost_;
  Heard heard_;
};

TEST_F(BusServiceRenewalsTest, AServiceThatRestartsIsLostOnceThenRenewed) {
  owner_.Run("");
  EXPECT_EQ(Take(), Heard{"gone"});

  owner_.Run(":1.9");
  EXPECT_EQ(Take(), Heard{"renew"});
}

TEST_F(BusServiceRenewalsTest, AServiceThatTakesTheNameOverReplacesTheLast) {
  owner_.Run(":1.9");

  EXPECT_EQ(Take(), (Heard{"replaced", "renew"}));
}

// As when a Bus joins the bus again just as the service takes its name.
TEST_F(BusServiceRenewalsTest, AnOwnerNamedAsTheLastWasIsANewOne) {
  owner_.Run(":1.9");
  Take();

  owner_.Run(":1.9");

  EXPECT_EQ(Take(), (Heard{"replaced", "renew"}));
}

TEST_F(BusServiceRenewalsTest, ItStopsListeningWithWhatItListenedWith) {
  dbus::Bus::ServiceOwnerChangeCallback stopped;
  EXPECT_CALL(*bus_, UnlistenForServiceOwnerChange(kName, _))
      .WillOnce(SaveArg<1>(&stopped));

  service_.reset();

  EXPECT_EQ(stopped, owner_);
  owner_.Run(":1.9");
  EXPECT_EQ(Take(), Heard());
}

}  // namespace
}  // namespace domicile
