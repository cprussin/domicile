// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_VIZ_SERVICE_DISPLAY_DOMICILE_PIXEL_FOR_PIXEL_H_
#define COMPONENTS_VIZ_SERVICE_DISPLAY_DOMICILE_PIXEL_FOR_PIXEL_H_

namespace gfx {
class Transform;
}

namespace viz {
class SharedQuadState;
class TextureDrawQuad;
}  // namespace viz

namespace viz::domicile {

// Moves and resizes `quad`, a copy of a native window's in an aggregated pass,
// by a few pixels at most, so its `domicile_texels` land on whole pixels of
// the display, one each. `state` is the copy's own.
//
// The desk page is laid out at its densest monitor's scale. On a monitor with
// a lower one, a window starts part way into a pixel, and its box is a
// fraction of a pixel off the buffer its client drew for that monitor. Drawn
// there, every texel blends with its neighbors.
//
// Leaves alone a quad whose texels are not about a pixel big, as on a monitor
// the client did not draw for, one that is tilted, and one in a pass that is
// itself resampled, as `transform_to_root_target` says.
void DrawPixelForPixel(const TextureDrawQuad& quad,
                       const gfx::Transform& transform_to_root_target,
                       SharedQuadState& state);

}  // namespace viz::domicile

#endif  // COMPONENTS_VIZ_SERVICE_DISPLAY_DOMICILE_PIXEL_FOR_PIXEL_H_
