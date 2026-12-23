// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/trial_card.h"

#include <optional>
#include <string_view>

#include "base/test/values_test_util.h"
#include "components/domicile/common/command_replies.h"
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

std::optional<command_wire::TrialCardClosed> PickOf(std::string_view args) {
  return TrialCardPick(base::test::ParseJsonList(args));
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

TEST(TrialCardTest, OnlyItsTwoButtonsAreAPick) {
  EXPECT_EQ(PickOf(R"(["keep"])"), command_wire::TrialCardClosed::kKeep);
  EXPECT_EQ(PickOf(R"(["back"])"), command_wire::TrialCardClosed::kBack);
  for (const char* args : {"[]", R"(["hidden"])", R"(["keep", 1])", "[1]"}) {
    EXPECT_EQ(PickOf(args), std::nullopt) << args;
  }
}

}  // namespace
}  // namespace domicile
