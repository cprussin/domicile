// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include <optional>

#include "cc/trees/draw_property_utils.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/gfx/geometry/transform.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace cc {
namespace {

std::optional<gfx::Vector2dF> OffsetAt(float x, float y) {
  const gfx::Transform transform = gfx::Transform::MakeTranslation(x, y);
  return draw_property_utils::PixelAlignmentOffset(transform, transform);
}

TEST(DomicilePixelAlignmentTest, ALayerPartwayIntoAPixelIsOffsetByThatMuch) {
  EXPECT_EQ(OffsetAt(3.25f, -0.25f), gfx::Vector2dF(0.25f, 0.75f));
}

// A tiling's raster translation must be less than a pixel.
TEST(DomicilePixelAlignmentTest, ALayerAHairBeforeAPixelStartsOnIt) {
  EXPECT_EQ(OffsetAt(-1e-8f, -1e-8f), gfx::Vector2dF());
}

}  // namespace
}  // namespace cc
