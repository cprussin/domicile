// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/favicon_bitmap.h"

#include <vector>

#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/skia/include/core/SkBitmap.h"

namespace domicile {
namespace {

SkBitmap Bitmap(int width, int height) {
  SkBitmap bitmap;
  bitmap.allocN32Pixels(width, height);
  return bitmap;
}

TEST(FaviconBitmapTest, TheLargestThatFitsIsTheIcon) {
  const std::vector<SkBitmap> bitmaps = {Bitmap(16, 16), Bitmap(128, 128),
                                         Bitmap(32, 32), Bitmap(129, 129),
                                         Bitmap(64, 129)};
  EXPECT_EQ(LargestFavicon(bitmaps), &bitmaps[1]);
}

TEST(FaviconBitmapTest, NoneThatFitsIsNoIcon) {
  EXPECT_EQ(LargestFavicon({}), nullptr);
  const std::vector<SkBitmap> bitmaps = {Bitmap(129, 16), Bitmap(16, 129),
                                         SkBitmap()};
  EXPECT_EQ(LargestFavicon(bitmaps), nullptr);
}

}  // namespace
}  // namespace domicile
