// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_BROWSER_WINDOW_CAPTURE_TARGET_H_
#define COMPONENTS_DOMICILE_BROWSER_BROWSER_WINDOW_CAPTURE_TARGET_H_

#include <optional>
#include <string>

#include "base/callback_list.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "components/viz/common/surfaces/frame_sink_id.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {

// A browser window's own frame sink and its size in pixels, for a capture of
// the window alone, without the shell's page drawn over it.
struct BrowserWindowCaptureTarget {
  viz::FrameSinkId frame_sink_id;
  gfx::Size size_in_pixels;
  // Keeps the page drawing while the shell hides it, such as on another
  // workspace, until it runs. The capture holds it for its life.
  base::ScopedClosureRunner drawing;

  // The same page at the same size; `drawing` is not compared.
  friend bool operator==(const BrowserWindowCaptureTarget& a,
                         const BrowserWindowCaptureTarget& b) {
    return a.frame_sink_id == b.frame_sink_id &&
           a.size_in_pixels == b.size_in_pixels;
  }
};

// The target of a page that `frame_sink_id` draws, `size` DIPs big at `scale`
// pixels per DIP. nullopt when it is empty, as a page not yet laid out is.
std::optional<BrowserWindowCaptureTarget> BrowserWindowCaptureTargetOf(
    const viz::FrameSinkId& frame_sink_id,
    const gfx::Size& size,
    float scale);

// Finds browser window `window_id`'s target, or nullopt when it has none.
using BrowserWindowCaptureTargetFinder =
    base::RepeatingCallback<std::optional<BrowserWindowCaptureTarget>(
        const std::string& window_id)>;

// Set once by //chrome, which owns the browser windows (see
// chrome/browser/domicile/domicile_browser_windows.h). The browser's frame
// sink broker in //content asks it. UI thread only.
void SetBrowserWindowCaptureTargetFinder(BrowserWindowCaptureTargetFinder find);

// Browser window `window_id`'s target. nullopt when it has none, or before
// //chrome sets the finder.
std::optional<BrowserWindowCaptureTarget> FindBrowserWindowCaptureTarget(
    const std::string& window_id);

// Hears that `frame_sink_id` draws browser window `window_id`'s page now. A
// navigation can give the page a new renderer, and with it a new frame sink.
using BrowserWindowPageSwapped =
    base::RepeatingCallback<void(const std::string& window_id,
                                 const viz::FrameSinkId& frame_sink_id)>;

// Runs `swapped` on each NotifyBrowserWindowPageSwapped, until the
// subscription goes. UI thread only.
base::CallbackListSubscription WatchBrowserWindowPages(
    BrowserWindowPageSwapped swapped);

// Called by //chrome when a browser window's page has another frame sink.
void NotifyBrowserWindowPageSwapped(const std::string& window_id,
                                    const viz::FrameSinkId& frame_sink_id);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_BROWSER_WINDOW_CAPTURE_TARGET_H_
