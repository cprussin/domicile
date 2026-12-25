// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/ozone/platform/drm/domicile/drm_cursor_tint.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <ostream>
#include <utility>

#include "base/check.h"
#include "third_party/skia/include/core/SkBlendMode.h"
#include "third_party/skia/include/core/SkCanvas.h"
#include "third_party/skia/include/core/SkColor.h"
#include "third_party/skia/include/core/SkColorFilter.h"
#include "third_party/skia/include/core/SkImage.h"
#include "third_party/skia/include/core/SkPaint.h"
#include "third_party/skia/include/core/SkSamplingOptions.h"
#include "third_party/skia/include/effects/SkColorMatrix.h"

namespace ui {

namespace {

// An sRGB channel in linear light.
float LinearOf(uint8_t channel) {
  const float encoded = channel / 255.f;
  return encoded <= 0.04045f ? encoded / 12.92f
                             : std::pow((encoded + 0.055f) / 1.055f, 2.4f);
}

// A luminance encoded in PQ (SMPTE ST 2084).
uint8_t PqOf(float nits) {
  const float power = std::pow(nits / 10000.f, 2610.f / 16384.f);
  const float encoded =
      std::pow((3424.f / 4096.f + 2413.f / 128.f * power) /
                   (1.f + 2392.f / 128.f * power),
               2523.f / 32.f);
  return static_cast<uint8_t>(
      std::lround(std::clamp(encoded, 0.f, 1.f) * 255.f));
}

// `color`, in sRGB, warmed by `gains` and in BT.2020 PQ with white at
// `white_nits`.
SkColor PqColorOf(SkColor color,
                  const std::array<float, 3>& gains,
                  float white_nits) {
  const float r = LinearOf(SkColorGetR(color)) * gains[0] * white_nits;
  const float g = LinearOf(SkColorGetG(color)) * gains[1] * white_nits;
  const float b = LinearOf(SkColorGetB(color)) * gains[2] * white_nits;
  // BT.709's primaries in BT.2020's (ITU-R BT.2087).
  return SkColorSetARGB(SkColorGetA(color),
                        PqOf(0.6274f * r + 0.3293f * g + 0.0433f * b),
                        PqOf(0.0691f * r + 0.9195f * g + 0.0114f * b),
                        PqOf(0.0164f * r + 0.0880f * g + 0.8956f * b));
}

std::vector<SkBitmap> PqCursorBitmaps(const std::vector<SkBitmap>& bitmaps,
                                      const std::array<float, 3>& gains,
                                      float white_nits) {
  std::vector<SkBitmap> encoded;
  encoded.reserve(bitmaps.size());
  for (const SkBitmap& bitmap : bitmaps) {
    SkBitmap pq;
    CHECK(pq.tryAllocN32Pixels(bitmap.width(), bitmap.height()))
        << "domicile: no memory for a " << bitmap.width() << "x"
        << bitmap.height() << " pointer";
    for (int y = 0; y < bitmap.height(); ++y) {
      for (int x = 0; x < bitmap.width(); ++x) {
        const SkColor color = bitmap.getColor(x, y);
        // Most of a pointer is clear.
        *pq.getAddr32(x, y) =
            SkColorGetA(color) == 0
                ? 0
                : SkPreMultiplyColor(PqColorOf(color, gains, white_nits));
      }
    }
    encoded.push_back(std::move(pq));
  }
  return encoded;
}

}  // namespace

std::vector<SkBitmap> TintedCursorBitmaps(const std::vector<SkBitmap>& bitmaps,
                                          const CursorTint& tint) {
  const std::array<float, 3>& gains = tint.gains;
  if (tint.pq_white_nits) {
    return PqCursorBitmaps(bitmaps, gains, *tint.pq_white_nits);
  }
  // The ramp's gain is the light's to the 1/2.2: see `Ramps::matrix` in
  // domicile-compositor/src/gamma.rs.
  const auto encoded = [](float gain) { return std::pow(gain, 1.f / 2.2f); };
  SkColorMatrix scale;
  scale.setScale(encoded(gains[0]), encoded(gains[1]), encoded(gains[2]), 1.f);
  SkPaint paint;
  paint.setBlendMode(SkBlendMode::kSrc);
  paint.setColorFilter(SkColorFilters::Matrix(scale));

  std::vector<SkBitmap> tinted;
  tinted.reserve(bitmaps.size());
  for (const SkBitmap& bitmap : bitmaps) {
    SkBitmap warm;
    CHECK(warm.tryAllocPixels(bitmap.info()))
        << "domicile: no memory for a " << bitmap.width() << "x"
        << bitmap.height() << " pointer";
    warm.eraseColor(SK_ColorTRANSPARENT);
    SkCanvas(warm).drawImage(bitmap.asImage(), 0, 0, SkSamplingOptions(),
                             &paint);
    tinted.push_back(std::move(warm));
  }
  return tinted;
}

}  // namespace ui
