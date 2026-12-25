// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/pointer_buttons.h"

#include <optional>

#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

constexpr uint32_t kLeft = 0x110;
constexpr uint32_t kRight = 0x111;
constexpr uint32_t kMiddle = 0x112;

// Left down, right down, left up, right up: the page hears a `pointerdown`,
// two `pointermove`s and a `pointerup`.
TEST(PointerButtonsTest, EachOfTwoHeldButtonsGoesDownAndUp) {
  EXPECT_EQ(ButtonChangeOf(0, 1), (ButtonChange{kLeft, true}));
  EXPECT_EQ(ButtonChangeOf(2, 1 | 2), (ButtonChange{kRight, true}));
  EXPECT_EQ(ButtonChangeOf(0, 2), (ButtonChange{kLeft, false}));
  EXPECT_EQ(ButtonChangeOf(2, 0), (ButtonChange{kRight, false}));
}

// `button` numbers the middle one 1, and `buttons` gives it the third bit.
TEST(PointerButtonsTest, TheMiddleButtonIsTheThirdBit) {
  EXPECT_EQ(ButtonChangeOf(1, 4), (ButtonChange{kMiddle, true}));
  EXPECT_EQ(ButtonChangeOf(1, 1 | 2), (ButtonChange{kMiddle, false}));
}

TEST(PointerButtonsTest, AMoveWithAButtonHeldChangesNone) {
  EXPECT_EQ(ButtonChangeOf(-1, 1), std::nullopt);
}

TEST(PointerButtonsTest, AButtonWithNoCodeChangesNone) {
  EXPECT_EQ(ButtonChangeOf(3, 8), std::nullopt);
}

}  // namespace
}  // namespace domicile
