// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_FAVICON_BITMAP_H_
#define COMPONENTS_DOMICILE_BROWSER_FAVICON_BITMAP_H_

#include "base/containers/span.h"

class SkBitmap;

namespace domicile {

// The most pixels a side a page's favicon is read at.
inline constexpr int kFaviconPixels = 128;

// The largest of `bitmaps` that fits kFaviconPixels, or null for none. The
// renderer resizes an icon to fit when none of its sizes does.
const SkBitmap* LargestFavicon(base::span<const SkBitmap> bitmaps);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_FAVICON_BITMAP_H_
