// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_TARGETS_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_TARGETS_H_

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/functional/function_ref.h"
#include "components/domicile/mojom/browser_windows.mojom.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/vector2d.h"

namespace content {
class RenderFrameHost;
}  // namespace content

namespace domicile {

// How a shell labels the links and controls in a browser window's page for the
// keyboard, and presses one. See BrowserWindows.HintTargets and PressTarget in
// components/domicile/mojom/browser_windows.mojom.

// An element in a page, as a shell's ref names it.
struct TargetElement {
  // The document the element is in, by a number no other document has had. A
  // DOMNodeId alone may name another element once its frame shows another page.
  int32_t document;
  // Its DOMNodeId.
  int32_t node;

  friend bool operator==(const TargetElement&, const TargetElement&) = default;
};

// The ref that names `element`: `<document>:<node>`.
std::string RefOf(const TargetElement& element);

// The element `ref` names, or nothing when RefOf made no such ref.
std::optional<TargetElement> ElementFor(std::string_view ref);

// A press of the mouse's main button at `point` in a widget whose top left is
// `on_screen` from the screen's: the pointer's move there, the button down and
// the button up. With Ctrl and Shift held when `new_window`, which opens a link
// in a new window, in front.
std::vector<blink::WebMouseEvent> PressAt(const gfx::PointF& point,
                                          const gfx::Vector2d& on_screen,
                                          bool new_window);

// Whether a shell may read and press in a frame.
using MayReadFrame = base::FunctionRef<bool(content::RenderFrameHost&)>;

// The links and controls shown in the page of `main_frame`, in all its frames,
// main frame first. Boxes are in the page's CSS pixels. A frame whose renderer
// is too busy to answer in time is left out, as is one `may` refuses. Never
// answers null.
//
// What the page draws over an iframe of another site is not seen: that
// iframe's renderer knows only its own page.
void ListTargets(content::RenderFrameHost& main_frame,
                 MayReadFrame may,
                 mojom::BrowserWindows::HintTargetsCallback callback);

// Presses the element `ref` names in the page of `main_frame`, with the
// events of PressAt, which the page hears as the user's own. Answers whether
// it did: not for an element no press reaches any more, nor one in a frame
// `may` refuses. Never answers null.
void PressTarget(content::RenderFrameHost& main_frame,
                 MayReadFrame may,
                 std::string_view ref,
                 bool new_window,
                 mojom::BrowserWindows::PressTargetCallback callback);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_TARGETS_H_
