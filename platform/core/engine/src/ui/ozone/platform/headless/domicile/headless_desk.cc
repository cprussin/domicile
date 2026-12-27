// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/ozone/platform/headless/domicile/headless_desk.h"

#include <stdint.h>

#include <algorithm>
#include <limits>
#include <optional>
#include <vector>

#include "base/logging.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "ui/gfx/display_color_spaces.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/ozone/platform/drm/domicile/drm_pointer_crossing.h"

namespace ui {
namespace {

// Returns `layout`'s entry for display `id`, or `nullptr` if it has none.
const DomicileDisplayLayout* WantedFor(
    const std::vector<DomicileDisplayLayout>& layout,
    int64_t id) {
  const auto found = std::ranges::find(layout, id, &DomicileDisplayLayout::id);
  return found == layout.end() ? nullptr : &*found;
}

// The right edge of every display `layout` places among `virtuals`.
int PlacedRightEdge(const std::vector<DomicileVirtualDisplay>& virtuals,
                    const std::vector<DomicileDisplayLayout>& layout) {
  int right = 0;
  for (const DomicileVirtualDisplay& one : virtuals) {
    if (const DomicileDisplayLayout* wanted = WantedFor(layout, one.id)) {
      right = std::max(right, wanted->origin.x() + one.mode.width());
    }
  }
  return right;
}

// `PointerInWindow` and `PointerCrossingFor` tell windows apart by widget. A
// headless desk's own are not at hand here, so each display gets a stand-in.
struct StandIns {
  std::vector<PointerScreen> screens;
  // The one for the display the shell's window is on, or null before the
  // first desk, when no display holds it. The pixel row is the desk then.
  gfx::AcceleratedWidget host = gfx::kNullAcceleratedWidget;
};

StandIns StandInsFor(const std::vector<display::Display>& displays,
                     const gfx::Rect& host) {
  StandIns stand_ins;
  for (const display::Display& one : displays) {
    const gfx::AcceleratedWidget stand_in =
        static_cast<gfx::AcceleratedWidget>(stand_ins.screens.size() + 1);
    stand_ins.screens.push_back(
        PointerScreen{.window = stand_in,
                      .bounds_in_screen = one.bounds(),
                      .rotation = one.rotation()});
    if (one.bounds().origin() == host.origin()) {
      stand_ins.host = stand_in;
    }
  }
  if (stand_ins.host == gfx::kNullAcceleratedWidget) {
    VLOG(1) << "domicile: the shell's window at " << host.origin().ToString()
            << " is on no display of " << displays.size()
            << "; its pointer keeps to the pixel row";
  }
  return stand_ins;
}

}  // namespace

HeadlessDesk HeadlessDeskOf(
    const display::Display& placeholder,
    const std::vector<DomicileVirtualDisplay>& virtuals,
    const std::vector<DomicileDisplayLayout>& layout) {
  HeadlessDesk desk;
  if (virtuals.empty()) {
    desk.displays.push_back(placeholder);
    desk.connectors[placeholder.id()] = kHeadlessPlaceholderConnector;
    return desk;
  }
  int next_x = PlacedRightEdge(virtuals, layout);
  for (const DomicileVirtualDisplay& one : virtuals) {
    const DomicileDisplayLayout* wanted = WantedFor(layout, one.id);
    const gfx::Point origin =
        wanted != nullptr ? wanted->origin : gfx::Point(next_x, 0);
    if (wanted == nullptr) {
      next_x += one.mode.width();
    }
    // Not named `display`, which would shadow the namespace.
    display::Display screen(one.id, gfx::Rect(origin, one.mode));
    screen.set_display_frequency(static_cast<float>(one.refresh_mhz) /
                                 1000.f);
    screen.set_label(one.name);
    if (wanted != nullptr) {
      // As DRM's `TurnAndScale`: the bounds stay pixels, and the window lays
      // its page out at the scale.
      screen.set_device_scale_factor(static_cast<float>(wanted->scale));
      screen.set_size_in_pixels(one.mode);
    }
    desk.displays.push_back(screen);
    desk.connectors[one.id] = base::StrCat(
        {"virtual-",
         base::NumberToString(one.id & std::numeric_limits<int64_t>::max())});
  }
  return desk;
}

gfx::PointF DeskHostPointOf(const std::vector<display::Display>& displays,
                            const std::vector<DomicileDisplayLayout>& layout,
                            const gfx::Rect& host,
                            const gfx::PointF& location) {
  const StandIns stand_ins = StandInsFor(displays, host);
  if (stand_ins.host == gfx::kNullAcceleratedWidget) {
    return location - host.OffsetFromOrigin();
  }
  return PointerInWindow(stand_ins.screens, layout, location, stand_ins.host);
}

gfx::PointF DeskPixelOf(const std::vector<display::Display>& displays,
                        const std::vector<DomicileDisplayLayout>& layout,
                        const gfx::Rect& host,
                        const gfx::PointF& location) {
  const StandIns stand_ins = StandInsFor(displays, host);
  if (stand_ins.host == gfx::kNullAcceleratedWidget) {
    return location + host.OffsetFromOrigin();
  }
  const std::optional<PointerCrossing> crossing = PointerCrossingFor(
      stand_ins.screens, layout, stand_ins.host, location);
  const PointerCrossing at =
      crossing.value_or(PointerCrossing{stand_ins.host, location});
  const gfx::Rect& on =
      std::ranges::find(stand_ins.screens, at.window, &PointerScreen::window)
          ->bounds_in_screen;
  return gfx::PointF(
      on.x() + std::clamp(at.location.x(), 0.f, on.width() - 1.f),
      on.y() + std::clamp(at.location.y(), 0.f, on.height() - 1.f));
}

}  // namespace ui
