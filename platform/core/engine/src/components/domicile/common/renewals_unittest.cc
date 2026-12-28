// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/renewals.h"

#include <string>
#include <utility>
#include <vector>

#include "base/callback_list.h"
#include "base/functional/callback.h"
#include "base/test/bind.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using Heard = std::vector<std::string>;

class RenewalsTest : public testing::Test {
 protected:
  base::RepeatingClosure Say(const std::string& what) {
    return base::BindLambdaForTesting([this, what] { heard_.push_back(what); });
  }

  Heard Take() { return std::exchange(heard_, {}); }

  Renewals service_;

 private:
  Heard heard_;
};

TEST_F(RenewalsTest, AHoldIsMadeOnceTheServiceIsUpAndWithEachNextOne) {
  const auto hold = service_.Hold(Say("hold"));
  EXPECT_EQ(Take(), Heard());

  service_.ServiceUp();
  EXPECT_EQ(Take(), Heard{"hold"});

  service_.ServiceGone();
  EXPECT_EQ(Take(), Heard());
  service_.ServiceUp();
  EXPECT_EQ(Take(), Heard{"hold"});
}

TEST_F(RenewalsTest, AHoldAddedWhileTheServiceIsUpIsMadeAtOnce) {
  service_.ServiceUp();

  const auto hold = service_.Hold(Say("hold"));

  EXPECT_EQ(Take(), Heard{"hold"});
}

TEST_F(RenewalsTest, AHoldAddedWhileTheServiceIsDownWaitsForTheNext) {
  service_.ServiceUp();
  service_.ServiceGone();

  const auto hold = service_.Hold(Say("hold"));
  EXPECT_EQ(Take(), Heard());

  service_.ServiceUp();
  EXPECT_EQ(Take(), Heard{"hold"});
}

TEST_F(RenewalsTest, AServiceReplacedUnseenIsANewOne) {
  service_.ServiceUp();
  const auto hold = service_.Hold(Say("hold"));
  Take();

  service_.ServiceUp();

  EXPECT_EQ(Take(), Heard{"hold"});
}

TEST_F(RenewalsTest, HoldsAreMadeInTheOrderTheyWereAdded) {
  const auto first = service_.Hold(Say("first"));
  const auto second = service_.Hold(Say("second"));

  service_.ServiceUp();

  EXPECT_EQ(Take(), (Heard{"first", "second"}));
}

TEST_F(RenewalsTest, AHoldLetGoWhileTheServiceIsDownIsNotMadeAgain) {
  service_.ServiceUp();
  {
    const auto hold = service_.Hold(Say("hold"));
    service_.ServiceGone();
    Take();
  }

  service_.ServiceUp();

  EXPECT_EQ(Take(), Heard());
}

TEST_F(RenewalsTest, WhatIsLostWithAServiceIsSaidAsItGoes) {
  const auto lost = service_.WhenLost(Say("lost"));

  service_.ServiceUp();
  EXPECT_EQ(Take(), Heard());
  service_.ServiceGone();
  EXPECT_EQ(Take(), Heard{"lost"});
}

}  // namespace
}  // namespace domicile
