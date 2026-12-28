// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/escape_watch.h"

#include <utility>

#include "base/location.h"
#include "base/time/time.h"
#include "third_party/blink/public/common/input/web_input_event.h"

namespace domicile {

EscapeWatch::EscapeWatch(content::RenderWidgetHost& widget,
                         bool list,
                         base::OnceClosure unanswered)
    : list_(list) {
  input_.Observe(&widget);
  widget_.Observe(&widget);
  timer_.Start(FROM_HERE, base::Seconds(1), std::move(unanswered));
}

EscapeWatch::~EscapeWatch() = default;

void EscapeWatch::OnInputEventAck(const content::RenderWidgetHost& widget,
                                  blink::mojom::InputEventResultSource source,
                                  blink::mojom::InputEventResultState state,
                                  const blink::WebInputEvent& event) {
  // Keys are answered in turn, so any press after the Escape will do.
  if (event.GetType() == blink::WebInputEvent::Type::kRawKeyDown ||
      event.GetType() == blink::WebInputEvent::Type::kKeyDown) {
    timer_.Stop();
  }
}

void EscapeWatch::RenderWidgetHostDestroyed(content::RenderWidgetHost* widget) {
  // The page closed the list for the key. A page that is gone itself answers
  // nothing, so the timer runs on.
  if (list_) {
    timer_.Stop();
  }
  input_.Reset();
  widget_.Reset();
}

}  // namespace domicile
