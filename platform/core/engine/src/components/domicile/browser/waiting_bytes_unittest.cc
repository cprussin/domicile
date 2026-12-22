// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/waiting_bytes.h"

#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

TEST(WaitingBytesTest, GivesBackInOrderAndMakesRoomAsItDoes) {
  WaitingBytes waiting(/*most=*/5);

  EXPECT_TRUE(waiting.Push("abc"));
  EXPECT_FALSE(waiting.Push("def"));
  EXPECT_TRUE(waiting.Push("de"));

  EXPECT_EQ(waiting.Pop(), "abc");
  EXPECT_TRUE(waiting.Push("fgh"));
  EXPECT_EQ(waiting.Pop(), "de");
  EXPECT_EQ(waiting.Pop(), "fgh");
  EXPECT_TRUE(waiting.empty());
}

}  // namespace
}  // namespace domicile
