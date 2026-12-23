// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/newest_sender.h"

#include <memory>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

class NewestSenderTest : public testing::Test {
 protected:
  // Hears the oldest value sent and not heard.
  void Hear() {
    base::OnceClosure heard = std::move(heard_.front());
    heard_.erase(heard_.begin());
    std::move(heard).Run();
  }

  std::vector<int> sent_;
  std::vector<base::OnceClosure> heard_;
  std::unique_ptr<NewestSender<int>> sender_ =
      std::make_unique<NewestSender<int>>(base::BindRepeating(
          [](NewestSenderTest* test, int value, base::OnceClosure heard) {
            test->sent_.push_back(value);
            test->heard_.push_back(std::move(heard));
          },
          base::Unretained(this)));
};

TEST_F(NewestSenderTest, SendsAtOnceWhenEverythingWasHeard) {
  sender_->Set(1);
  EXPECT_EQ(sent_, std::vector<int>({1}));
  Hear();
  sender_->Set(2);
  EXPECT_EQ(sent_, std::vector<int>({1, 2}));
}

TEST_F(NewestSenderTest, OnlyTheNewestWaitsToBeHeard) {
  sender_->Set(1);
  sender_->Set(2);
  sender_->Set(3);
  EXPECT_EQ(sent_, std::vector<int>({1}));
  Hear();
  EXPECT_EQ(sent_, std::vector<int>({1, 3}));
  Hear();
  EXPECT_EQ(sent_, std::vector<int>({1, 3}));
}

TEST_F(NewestSenderTest, AValueHeardAfterItIsGoneIsNothing) {
  sender_->Set(1);
  sender_->Set(2);
  sender_.reset();
  Hear();
  EXPECT_EQ(sent_, std::vector<int>({1}));
}

}  // namespace
}  // namespace domicile
