// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/engine_flags.h"

#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using command_wire::EngineFlag;
using command_wire::FlagReason;
using command_wire::FlagUnavailable;
using ::testing::ElementsAre;
using ::testing::IsEmpty;

EngineFlag Flag(std::optional<FlagUnavailable> unavailable) {
  return {.id = "a-flag",
          .options = {"Default", "Enabled"},
          .unavailable = std::move(unavailable)};
}

TEST(EngineFlagsTest, ChangesOnlyReviewedFlags) {
  EXPECT_EQ(WhyFlagIsLocked("overlay-scrollbars"), std::nullopt);
  EXPECT_EQ(WhyFlagIsLocked("root-scrollbar-follows-browser-theme"),
            std::nullopt);
  // One a new Chromium brings.
  EXPECT_EQ(WhyFlagIsLocked("a-flag-nobody-has-read"),
            FlagUnavailable{.reason = FlagReason::kUnchecked});
}

TEST(EngineFlagsTest, LocksAFlagThatWeakensAProtectionAndSaysHow) {
  EXPECT_EQ(WhyFlagIsLocked("site-isolation-trial-opt-out"),
            (FlagUnavailable{.detail = "a site could read another site's data",
                             .reason = FlagReason::kProtection}));
}

TEST(EngineFlagsTest, LocksAFlagForAPartOfChromeThatIsMissing) {
  EXPECT_EQ(WhyFlagIsLocked("writer-api"),
            FlagUnavailable{.reason = FlagReason::kMissingPart});
  // By how its id starts.
  EXPECT_EQ(WhyFlagIsLocked("ntp-a-new-module"),
            FlagUnavailable{.reason = FlagReason::kMissingPart});
}

TEST(EngineFlagsTest, FindsTheFeaturesAListNames) {
  EXPECT_THAT(FeaturesNamedIn("A,B<Trial.Group,C:one/1/two/2, D.Group,"),
              ElementsAre("A", "B", "C", "D"));
  EXPECT_THAT(FeaturesNamedIn(""), IsEmpty());
}

TEST(EngineFlagsTest, RefusesAnOptionAFlagLacks) {
  EXPECT_EQ(WhyFlagIsRefused(Flag(std::nullopt), 1, std::nullopt),
            std::nullopt);
  EXPECT_EQ(WhyFlagIsRefused(Flag(std::nullopt), 2, std::nullopt),
            "flag a-flag has no option 2: it has 2");
}

TEST(EngineFlagsTest, ResetsALockedFlagButChangesItNoOtherWay) {
  const EngineFlag locked =
      Flag(FlagUnavailable{.reason = FlagReason::kUnchecked});
  EXPECT_EQ(WhyFlagIsRefused(locked, 0, std::nullopt), std::nullopt);
  EXPECT_EQ(WhyFlagIsRefused(locked, 1, std::nullopt),
            "flag a-flag can't be changed");
  EXPECT_EQ(WhyFlagIsRefused(locked, 0, "https://a.example"),
            "flag a-flag takes no text with its default");
}

TEST(EngineFlagsTest, TakesTextOnlyForAFlagThatHasSome) {
  EXPECT_EQ(WhyFlagIsRefused(Flag(std::nullopt), 1, "https://a.example"),
            "flag a-flag takes no text");
  EngineFlag flag = Flag(std::nullopt);
  flag.text = "";
  EXPECT_EQ(WhyFlagIsRefused(flag, 1, "https://a.example"), std::nullopt);
}

}  // namespace
}  // namespace domicile
