// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/viz/service/display_embedder/domicile/spare_buffers.h"

#include <algorithm>

#include "base/feature_list.h"
#include "base/metrics/field_trial_params.h"

namespace viz::domicile {
namespace {

// Off with --disable-features=DomicileFreeSpareBuffers.
BASE_FEATURE(kDomicileFreeSpareBuffers, base::FEATURE_ENABLED_BY_DEFAULT);

// 2 keeps a still screen's next buffer ready:
// --enable-features=DomicileFreeSpareBuffers:at_rest/2.
BASE_FEATURE_PARAM(int,
                   kBuffersAtRest,
                   &kDomicileFreeSpareBuffers,
                   "at_rest",
                   1);

constexpr size_t kForFramesApart = 2;

// Frames less than this apart need every buffer: 20 a second or more.
constexpr base::TimeDelta kClose = base::Milliseconds(50);

constexpr base::TimeDelta kKept = base::Seconds(10);

// Whether something at `then`, null for never, still counts at `now`.
bool StillCounts(base::TimeTicks then, base::TimeTicks now) {
  return !then.is_null() && now - then < kKept;
}

}  // namespace

// static
std::optional<SpareBuffers> SpareBuffers::FromFeature() {
  return base::FeatureList::IsEnabled(kDomicileFreeSpareBuffers)
             ? std::make_optional<SpareBuffers>(
                   static_cast<size_t>(std::max(1, kBuffersAtRest.Get())))
             : std::nullopt;
}

SpareBuffers::SpareBuffers(size_t at_rest) : at_rest_(at_rest) {}

void SpareBuffers::OnFrame(base::TimeTicks now) {
  if (!last_frame_.is_null() && now - last_frame_ < kClose) {
    last_close_frame_ = now;
  }
  last_frame_ = now;
}

size_t SpareBuffers::Wanted(size_t all, base::TimeTicks now) const {
  if (StillCounts(last_close_frame_, now)) {
    return all;
  }
  return std::min(all, StillCounts(last_frame_, now)
                           ? std::max(at_rest_, kForFramesApart)
                           : at_rest_);
}

std::optional<base::TimeDelta> SpareBuffers::UntilFewer(
    base::TimeTicks now) const {
  if (StillCounts(last_close_frame_, now)) {
    return last_close_frame_ + kKept - now;
  }
  if (StillCounts(last_frame_, now)) {
    return last_frame_ + kKept - now;
  }
  return std::nullopt;
}

}  // namespace viz::domicile
