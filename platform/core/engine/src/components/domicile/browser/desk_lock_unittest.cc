// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_lock.h"

#include <vector>

#include "base/functional/bind.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

TEST(DeskLockTest, SaysWhenItChangesAndOnlyThen) {
  std::vector<bool> heard;
  DeskLock::OnChange(base::BindRepeating(
      [](std::vector<bool>* heard) { heard->push_back(DeskLock::IsLocked()); },
      &heard));
  DeskLock::Set(false);
  DeskLock::Set(true);
  DeskLock::Set(true);
  DeskLock::Set(false);
  DeskLock::OnChange({});
  EXPECT_EQ(heard, (std::vector<bool>{true, false}));
}

}  // namespace
}  // namespace domicile
