// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/viz/service/display/domicile/pixel_for_pixel.h"

#include <cmath>

#include "components/viz/common/quads/shared_quad_state.h"
#include "components/viz/common/quads/texture_draw_quad.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/geometry/size_f.h"
#include "ui/gfx/geometry/transform.h"
#include "ui/gfx/geometry/transform_util.h"

namespace viz::domicile {

namespace {

// A client draws whole logical units, so its buffer can be most of one longer
// than its box, and rounding leaves it up to a pixel shorter.
constexpr float kMostPast = 3.f;
constexpr float kMostShort = 1.f;

// Forgives the noise of 32-bit scales.
constexpr float kNoise = 0.01f;

bool AboutAPixelEach(float texels, float pixels) {
  return texels - pixels < kMostPast && pixels - texels < kMostShort + kNoise;
}

// Whether a quarter turn, or three, is part of `transform`.
bool SwapsAxes(const gfx::Transform& transform) {
  return std::abs(transform.rc(0, 1)) > std::abs(transform.rc(0, 0));
}

// Whether whole pixels of a pass are whole pixels of the display.
bool SharesPixelGrid(const gfx::Transform& to_root) {
  if (!to_root.NonDegeneratePreserves2dAxisAlignment()) {
    return false;
  }
  const gfx::RectF pixel = to_root.MapRect(gfx::RectF(0.f, 0.f, 1.f, 1.f));
  return gfx::IsNearestRectWithinDistance(pixel, kNoise) &&
         gfx::ToNearestRect(pixel).size() == gfx::Size(1, 1);
}

}  // namespace

void DrawPixelForPixel(const TextureDrawQuad& quad,
                       const gfx::Transform& transform_to_root_target,
                       SharedQuadState& state) {
  gfx::Transform& to_target = state.quad_to_target_transform;
  if (!quad.domicile_texels.has_value() || quad.rect.IsEmpty() ||
      !to_target.NonDegeneratePreserves2dAxisAlignment() ||
      !SharesPixelGrid(transform_to_root_target)) {
    return;
  }
  const gfx::RectF drawn = to_target.MapRect(gfx::RectF(quad.rect));
  gfx::SizeF pixels(*quad.domicile_texels);
  if (SwapsAxes(to_target)) {
    pixels.Transpose();
  }
  if (!AboutAPixelEach(pixels.width(), drawn.width()) ||
      !AboutAPixelEach(pixels.height(), drawn.height())) {
    return;
  }
  const gfx::RectF whole(
      gfx::PointF(std::round(drawn.x()), std::round(drawn.y())), pixels);
  if (whole != drawn) {
    to_target = gfx::TransformBetweenRects(drawn, whole) * to_target;
  }
}

}  // namespace viz::domicile
