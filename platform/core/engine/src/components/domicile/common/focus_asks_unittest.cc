// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/focus_asks.h"

#include <string>

#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// The page's own id, which Blink says with a null string.
constexpr char kPage[] = "";

TEST(FocusAsksTest, AChangeNobodyAskedForIsTaken) {
  FocusAsks<std::string> asks;

  EXPECT_TRUE(asks.Heard("term"));
  EXPECT_TRUE(asks.Heard(kPage));
}

TEST(FocusAsksTest, TheAnswerToTheOnlyAskIsTaken) {
  FocusAsks<std::string> asks;
  asks.Asked("term");

  EXPECT_TRUE(asks.Heard("term"));
}

// A launcher closes, which gives the page the keyboard, and opens a window.
TEST(FocusAsksTest, AnOlderAsksAnswerDoesNotUndoANewerAsk) {
  FocusAsks<std::string> asks;
  asks.Asked(kPage);
  asks.Asked("term");

  EXPECT_FALSE(asks.Heard(kPage));
  EXPECT_TRUE(asks.Heard("term"));
}

// Two changes the compositor reported as one.
TEST(FocusAsksTest, TheNewestAnswerSettlesTheOldAsks) {
  FocusAsks<std::string> asks;
  asks.Asked("term");
  asks.Asked("editor");

  EXPECT_TRUE(asks.Heard("editor"));
  EXPECT_TRUE(asks.Heard(kPage));
}

// `term` had the keyboard already, so the ask changed nothing and is never
// answered. The window then closes.
TEST(FocusAsksTest, AnAskThatChangedNothingDoesNotHoldBackTheNextChange) {
  FocusAsks<std::string> asks;
  asks.Asked("term");

  EXPECT_TRUE(asks.Heard(kPage));
  EXPECT_TRUE(asks.Heard("term"));
}

TEST(FocusAsksTest, AskingTwiceForOneWindowIsOneAsk) {
  FocusAsks<std::string> asks;
  asks.Asked("term");
  asks.Asked("term");

  EXPECT_TRUE(asks.Heard("term"));
}

}  // namespace
}  // namespace domicile
