// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/favicon_bitmap.h"

#include "third_party/skia/include/core/SkBitmap.h"

namespace domicile {

const SkBitmap* LargestFavicon(base::span<const SkBitmap> bitmaps) {
  const SkBitmap* largest = nullptr;
  for (const SkBitmap& bitmap : bitmaps) {
    if (!bitmap.drawsNothing() && bitmap.width() <= kFaviconPixels &&
        bitmap.height() <= kFaviconPixels &&
        (largest == nullptr || bitmap.width() > largest->width())) {
      largest = &bitmap;
    }
  }
  return largest;
}

}  // namespace domicile
