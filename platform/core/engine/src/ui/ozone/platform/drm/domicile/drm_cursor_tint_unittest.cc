// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/ozone/platform/drm/domicile/drm_cursor_tint.h"

#include <vector>

#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/skia/include/core/SkBitmap.h"
#include "third_party/skia/include/core/SkColor.h"

namespace ui {
namespace {

SkBitmap Filled(SkColor color) {
  SkBitmap bitmap;
  bitmap.allocN32Pixels(2, 2);
  bitmap.eraseColor(color);
  return bitmap;
}

// A night light's linear gains for a ramp that halves green and quarters
// blue, as the compositor sends them.
constexpr CursorTint kWarm = {.gains = {1.f, 0.2176376f, 0.0473661f}};

TEST(DrmCursorTintTest, AWhitePointerIsWarmedAsARampWouldWarmIt) {
  const std::vector<SkBitmap> tinted =
      TintedCursorBitmaps({Filled(SK_ColorWHITE)}, kWarm);

  ASSERT_EQ(tinted.size(), 1u);
  const SkColor color = tinted[0].getColor(1, 1);
  EXPECT_EQ(SkColorGetA(color), 255u);
  EXPECT_EQ(SkColorGetR(color), 255u);
  EXPECT_NEAR(SkColorGetG(color), 128, 1);
  EXPECT_NEAR(SkColorGetB(color), 64, 1);
}

TEST(DrmCursorTintTest, ClearPixelsStayClear) {
  const std::vector<SkBitmap> tinted =
      TintedCursorBitmaps({Filled(SK_ColorTRANSPARENT)}, kWarm);

  EXPECT_EQ(SkColorGetA(tinted[0].getColor(0, 0)), 0u);
}

TEST(DrmCursorTintTest, EveryFrameOfAnAnimatedPointerIsWarmed) {
  const std::vector<SkBitmap> tinted = TintedCursorBitmaps(
      {Filled(SK_ColorWHITE), Filled(SK_ColorWHITE)}, kWarm);

  ASSERT_EQ(tinted.size(), 2u);
  EXPECT_NEAR(SkColorGetB(tinted[1].getColor(0, 0)), 64, 1);
}

TEST(DrmCursorTintTest, UntintedGainsDrawThePointerAsItIs) {
  const std::vector<SkBitmap> tinted =
      TintedCursorBitmaps({Filled(SkColorSetRGB(10, 200, 90))}, kUntinted);

  EXPECT_EQ(tinted[0].getColor(0, 0), SkColorSetRGB(10, 200, 90));
}

// PQ's code for 203 cd/m², HDR10's usual SDR white, is 0.581.
TEST(DrmCursorTintTest, OnAMonitorInHdrWhiteIsAsBrightAsThePages) {
  const std::vector<SkBitmap> tinted = TintedCursorBitmaps(
      {Filled(SK_ColorWHITE)}, {.pq_white_nits = 203.f});

  const SkColor color = tinted[0].getColor(1, 1);
  EXPECT_EQ(SkColorGetA(color), 255u);
  EXPECT_NEAR(SkColorGetR(color), 148, 1);
  EXPECT_NEAR(SkColorGetG(color), 148, 1);
  EXPECT_NEAR(SkColorGetB(color), 148, 1);
}

// sRGB's red at 203 cd/m² is 127, 14 and 3 cd/m² of BT.2020's primaries.
TEST(DrmCursorTintTest, OnAMonitorInHdrColorsAreInItsPrimaries) {
  const std::vector<SkBitmap> tinted =
      TintedCursorBitmaps({Filled(SK_ColorRED)}, {.pq_white_nits = 203.f});

  const SkColor color = tinted[0].getColor(1, 1);
  EXPECT_NEAR(SkColorGetR(color), 136, 1);
  EXPECT_NEAR(SkColorGetG(color), 83, 1);
  EXPECT_NEAR(SkColorGetB(color), 56, 1);
}

// Half the light of 203 cd/m² is 101.5, PQ's 0.509.
TEST(DrmCursorTintTest, OnAMonitorInHdrTheNightLightScalesLight) {
  const std::vector<SkBitmap> tinted = TintedCursorBitmaps(
      {Filled(SK_ColorWHITE)},
      {.gains = {0.5f, 0.5f, 0.5f}, .pq_white_nits = 203.f});

  EXPECT_NEAR(SkColorGetG(tinted[0].getColor(1, 1)), 130, 1);
}

TEST(DrmCursorTintTest, OnAMonitorInHdrClearPixelsStayClear) {
  const std::vector<SkBitmap> tinted = TintedCursorBitmaps(
      {Filled(SK_ColorTRANSPARENT)}, {.pq_white_nits = 203.f});

  EXPECT_EQ(SkColorGetA(tinted[0].getColor(0, 0)), 0u);
}

}  // namespace
}  // namespace ui
