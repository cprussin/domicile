// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef UI_OZONE_PLATFORM_DRM_DOMICILE_DRM_CURSOR_TINT_H_
#define UI_OZONE_PLATFORM_DRM_DOMICILE_DRM_CURSOR_TINT_H_

#include <array>
#include <optional>
#include <vector>

#include "third_party/skia/include/core/SkBitmap.h"

namespace ui {

// How a display draws the pointer.
struct CursorTint {
  // The night light's: red, green and blue, 0 to 1, in linear light.
  std::array<float, 3> gains = {1.f, 1.f, 1.f};
  // On a display driven in HDR10, the luminance of the pointer's white in
  // cd/m².
  std::optional<float> pq_white_nits;

  friend bool operator==(const CursorTint&, const CursorTint&) = default;
};

// Draws the pointer as it is.
inline constexpr CursorTint kUntinted;

// `bitmaps` as a display with `tint` draws them.
//
// - On a display whose CRTC has no gamma (a DisplayLink dock) viz warms the
//   frame through a color matrix, and the cursor plane skips it. A white
//   pointer on that warm screen looks blue, so its image is warmed instead.
// - Each encoded channel is scaled by its gain's 2.2nd root: what a CRTC's
//   ramp does to the pointer on every other monitor. Alpha is kept.
// - A panel in HDR10 reads the cursor plane as BT.2020 in PQ, where an sRGB
//   white is 10000 cd/m². So the image is warmed in linear light and encoded
//   as that.
std::vector<SkBitmap> TintedCursorBitmaps(const std::vector<SkBitmap>& bitmaps,
                                          const CursorTint& tint);

}  // namespace ui

#endif  // UI_OZONE_PLATFORM_DRM_DOMICILE_DRM_CURSOR_TINT_H_
