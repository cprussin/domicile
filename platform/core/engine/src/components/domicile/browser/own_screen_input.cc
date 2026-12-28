// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_input.h"

#include "ui/events/event.h"
#include "ui/events/types/event_type.h"

namespace domicile {

OwnScreenInput::OwnScreenInput() = default;

OwnScreenInput::~OwnScreenInput() = default;

void OwnScreenInput::Drawn(base::TimeTicks now) {
  drawn_ = now;
}

bool OwnScreenInput::Passes(const ui::Event& event,
                            bool at_screen,
                            base::TimeTicks now) {
  if (!at_screen) {
    return false;
  }
  const bool read = !drawn_.is_null() && now - drawn_ >= kUnread;
  switch (event.type()) {
    case ui::EventType::kKeyPressed: {
      const ui::DomCode code = event.AsKeyEvent()->code();
      if (event.AsKeyEvent()->is_repeat()) {
        return keys_.contains(code);
      }
      if (read) {
        keys_.insert(code);
      }
      return read;
    }
    case ui::EventType::kKeyReleased:
      return keys_.erase(event.AsKeyEvent()->code()) > 0;
    case ui::EventType::kMousePressed:
      if (read) {
        buttons_.insert(event.AsMouseEvent()->changed_button_flags());
      }
      return read;
    case ui::EventType::kMouseReleased:
      return buttons_.erase(event.AsMouseEvent()->changed_button_flags()) > 0;
    case ui::EventType::kMouseDragged:
      return !buttons_.empty();
    case ui::EventType::kTouchPressed:
      if (read) {
        touches_.insert(event.AsTouchEvent()->pointer_details().id);
      }
      return read;
    case ui::EventType::kTouchMoved:
      return touches_.contains(event.AsTouchEvent()->pointer_details().id);
    case ui::EventType::kTouchReleased:
    case ui::EventType::kTouchCancelled:
      return touches_.erase(event.AsTouchEvent()->pointer_details().id) > 0;
    default:
      return true;
  }
}

}  // namespace domicile
