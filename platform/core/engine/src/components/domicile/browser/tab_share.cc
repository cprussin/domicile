// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/tab_share.h"

#include <utility>

#include "base/check.h"

namespace domicile {

TabShare::TabShare(Report report) : report_(std::move(report)) {}

TabShare::~TabShare() = default;

gfx::NativeViewId TabShare::OnStarted(
    base::RepeatingClosure stop,
    SourceCallback source,
    const std::string& label,
    std::vector<content::DesktopMediaID> screen_capture_ids,
    StateChangeCallback state_change) {
  // A capture starts once.
  CHECK(report_);
  reported_ = std::move(report_).Run(std::move(stop), std::move(source));
  return 0;
}

// The tab it changes to is reported by a TabShare of its own.
void TabShare::OnDeviceStoppedForSourceChange(
    const std::string& label,
    const content::DesktopMediaID& old_media_id,
    const content::DesktopMediaID& new_media_id,
    bool captured_surface_control_active) {}

// The capture ends, and this with it, once its last device stops.
void TabShare::OnDeviceStopped(const std::string& label,
                               const content::DesktopMediaID& media_id) {}

}  // namespace domicile
