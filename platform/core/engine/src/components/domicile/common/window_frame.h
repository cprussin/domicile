// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_COMMON_WINDOW_FRAME_H_
#define COMPONENTS_DOMICILE_COMMON_WINDOW_FRAME_H_

#include <cstdint>

#include "components/viz/common/quads/compositor_frame_metadata.h"
#include "ui/gfx/geometry/rect.h"

namespace domicile {

// The metadata of a frame showing a client's window at `device_scale_factor`,
// numbered `frame_token`. Both window sinks submit with it: the engine
// library's and the browser-held one.
//
// A window the page does not draw (another workspace, a background tab)
// still submits, and each frame goes undrawn. Past a few undrawn frames viz
// sends BeginFrames at most once a second, and only those carry the frames'
// failed presentation timing. Each sink counts a frame as in viz until its
// timing comes back, so a cast hidden window would stall at a frame a second.
// These sinks never ask for BeginFrames to draw, so there is nothing to
// throttle: the frames may not be.
viz::CompositorFrameMetadata WindowFrameMetadata(float device_scale_factor,
                                                 uint32_t frame_token);

// What of a window's `box` a frame redraws, for a client that changed
// `damage` of it. Viz moves a window's pixels by a few to sharpen it
// (//components/viz/service/display/domicile/pixel_for_pixel.h), so what is
// around the change is redrawn too.
gfx::Rect WindowDamage(const gfx::Rect& damage, const gfx::Rect& box);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_COMMON_WINDOW_FRAME_H_
