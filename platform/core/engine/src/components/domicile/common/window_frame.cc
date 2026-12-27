// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/window_frame.h"

#include "components/viz/common/frame_sinks/begin_frame_args.h"

namespace domicile {

namespace {

// The most viz moves a pixel, 3.5 of a monitor's, on one a third as dense as
// the page.
constexpr int kMostMoved = 11;

}  // namespace

viz::CompositorFrameMetadata WindowFrameMetadata(float device_scale_factor,
                                                 uint32_t frame_token) {
  viz::CompositorFrameMetadata metadata;
  // Frames follow the client's commits, not BeginFrames.
  metadata.begin_frame_ack = viz::BeginFrameAck::CreateManualAckWithDamage();
  metadata.device_scale_factor = device_scale_factor;
  metadata.frame_token = frame_token;
  metadata.may_throttle_if_undrawn_frames = false;
  return metadata;
}

gfx::Rect WindowDamage(const gfx::Rect& damage, const gfx::Rect& box) {
  gfx::Rect redrawn = damage;
  redrawn.Outset(kMostMoved);
  redrawn.Intersect(box);
  return redrawn;
}

}  // namespace domicile
