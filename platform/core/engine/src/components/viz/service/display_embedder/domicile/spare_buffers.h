// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_VIZ_SERVICE_DISPLAY_EMBEDDER_DOMICILE_SPARE_BUFFERS_H_
#define COMPONENTS_VIZ_SERVICE_DISPLAY_EMBEDDER_DOMICILE_SPARE_BUFFERS_H_

#include <stddef.h>

#include <optional>

#include "base/time/time.h"

namespace viz::domicile {

// How many screen buffers a BufferQueue keeps, by how often its screen
// changes. A buffer is as large as the screen: 32 MiB at 4K.
//
// - Frames close together need every buffer, so one can be drawn while
//   another waits for the monitor.
// - Frames apart, such as a clock's, need two: the one shown and the next.
// - A still screen needs the one shown.
//
// A buffer goes 10 s after it was last needed. Making it again costs the
// next frame an allocation and a whole redraw.
class SpareBuffers {
 public:
  // The buffers to keep as DomicileFreeSpareBuffers says, or nullopt with
  // that feature off, which keeps them all.
  static std::optional<SpareBuffers> FromFeature();

  // `at_rest` is how many a still screen keeps.
  explicit SpareBuffers(size_t at_rest);

  // A frame is about to be drawn.
  void OnFrame(base::TimeTicks now);

  // How many of `all` buffers to keep, the one shown included.
  size_t Wanted(size_t all, base::TimeTicks now) const;

  // How long until `Wanted` is less, or nullopt if only a frame changes it.
  std::optional<base::TimeDelta> UntilFewer(base::TimeTicks now) const;

 private:
  size_t at_rest_;
  base::TimeTicks last_frame_;
  // The last frame that came close after another.
  base::TimeTicks last_close_frame_;
};

}  // namespace viz::domicile

#endif  // COMPONENTS_VIZ_SERVICE_DISPLAY_EMBEDDER_DOMICILE_SPARE_BUFFERS_H_
