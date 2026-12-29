// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/trial_card.h"

#include <optional>
#include <string_view>
#include <utility>

#include "base/test/values_test_util.h"
#include "components/domicile/common/command_lines.h"
#include "components/domicile/common/command_replies.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {
namespace {

constexpr gfx::Size kDesk(1920, 1080);

std::optional<gfx::Rect> BoundsOf(std::string_view drew,
                                  const gfx::Size& desk = kDesk) {
  return TrialCardBounds(base::test::ParseJsonList(drew), desk);
}

std::optional<command_wire::ReplyTrialCard> AnswerOf(std::string_view args) {
  return TrialCardAnswer(base::test::ParseJsonList(args));
}

TEST(TrialCardTest, IsAtTheBottomInTheMiddle) {
  EXPECT_EQ(BoundsOf("[500, 80]"), gfx::Rect(710, 980, 500, 80));
}

TEST(TrialCardTest, LeavesTheDeskInView) {
  EXPECT_EQ(BoundsOf("[9000, 9000]"), gfx::Rect(640, 740, 640, 320));
  EXPECT_EQ(BoundsOf("[640, 80]", gfx::Size(400, 300)),
            gfx::Rect(20, 200, 360, 80));
}

TEST(TrialCardTest, APageThatSaysNoSizeHasNoPlace) {
  for (const char* drew :
       {"[]", "[500]", "[500, 0]", "[-1, 80]", R"(["500", "80"])"}) {
    EXPECT_EQ(BoundsOf(drew), std::nullopt) << drew;
  }
}

TEST(TrialCardTest, OnlyItsButtonsAreAPick) {
  using command_wire::TrialCardPick;
  for (const auto& [args, picked] :
       {std::pair(R"(["keep"])", TrialCardPick::kKeep),
        std::pair(R"(["back"])", TrialCardPick::kBack),
        std::pair(R"(["undo"])", TrialCardPick::kUndo),
        std::pair(R"(["stop"])", TrialCardPick::kStop)}) {
    EXPECT_EQ(AnswerOf(args), command_wire::ReplyTrialCard{.picked = picked})
        << args;
  }
  EXPECT_EQ(AnswerOf(R"(["change", "A bigger bar"])"),
            (command_wire::ReplyTrialCard{.change = "A bigger bar",
                                          .picked = TrialCardPick::kChange}));
  for (const char* args :
       {"[]", R"(["hidden"])", R"(["keep", 1])", "[1]", R"(["change"])",
        R"(["change", ""])", R"(["change", 1])", R"(["undo", "it"])"}) {
    EXPECT_EQ(AnswerOf(args), std::nullopt) << args;
  }
}

TEST(TrialCardTest, StaysWhileTheShellIsChanged) {
  using command_wire::TrialCardPick;
  EXPECT_TRUE(TrialCardStays(TrialCardPick::kChange));
  EXPECT_TRUE(TrialCardStays(TrialCardPick::kUndo));
  EXPECT_TRUE(TrialCardStays(TrialCardPick::kStop));
  EXPECT_FALSE(TrialCardStays(TrialCardPick::kKeep));
  EXPECT_FALSE(TrialCardStays(TrialCardPick::kBack));
  EXPECT_FALSE(TrialCardStays(TrialCardPick::kHidden));
}

TEST(TrialCardTest, ThePageHearsTheNamesAndTheChanges) {
  command_wire::CommandShowTrialCard card{.back_to = "Manganese",
                                          .trying = "Harbor"};
  EXPECT_THAT(TrialCardForPage(card), base::test::IsJson(R"({
    "trying": "Harbor", "backTo": "Manganese", "changes": null})"));

  card.changes = command_wire::TrialChanges{.made = 2};
  EXPECT_THAT(TrialCardForPage(card), base::test::IsJson(R"({
    "trying": "Harbor", "backTo": "Manganese",
    "changes": {"made": 2, "changing": false, "note": null}})"));

  card.changes->note = "It is as big as it gets.";
  EXPECT_THAT(TrialCardForPage(card), base::test::IsJson(R"({
    "trying": "Harbor", "backTo": "Manganese",
    "changes": {"made": 2, "changing": false,
                "note": "It is as big as it gets."}})"));
}

}  // namespace
}  // namespace domicile
