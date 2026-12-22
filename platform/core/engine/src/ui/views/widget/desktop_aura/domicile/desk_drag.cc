// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/views/widget/desktop_aura/domicile/desk_drag.h"

#include <utility>

#include "base/check.h"
#include "ui/base/dragdrop/drag_drop_types.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/platform_window/wm/wm_drop_handler.h"

namespace views {

DeskDragStep DeskDragStepFor(const ui::Event& event,
                             std::optional<ui::PointerId> finger) {
  if (event.type() == ui::EventType::kKeyPressed) {
    return event.AsKeyEvent()->key_code() == ui::VKEY_ESCAPE
               ? DeskDragStep::kCancel
               : DeskDragStep::kNone;
  }
  if (finger) {
    if (!event.IsTouchEvent() ||
        event.AsTouchEvent()->pointer_details().id != *finger) {
      return DeskDragStep::kNone;
    }
    switch (event.type()) {
      case ui::EventType::kTouchMoved:
        return DeskDragStep::kMove;
      case ui::EventType::kTouchReleased:
        return DeskDragStep::kRelease;
      case ui::EventType::kTouchCancelled:
        return DeskDragStep::kCancel;
      default:
        return DeskDragStep::kNone;
    }
  }
  switch (event.type()) {
    case ui::EventType::kMouseMoved:
    case ui::EventType::kMouseDragged:
      return DeskDragStep::kMove;
    case ui::EventType::kMouseReleased:
      return event.AsMouseEvent()->changed_button_flags() &
                     ui::EF_LEFT_MOUSE_BUTTON
                 ? DeskDragStep::kRelease
                 : DeskDragStep::kNone;
    default:
      return DeskDragStep::kNone;
  }
}

DeskDrag::DeskDrag(ui::WmDropHandler& target,
                   const ui::OSExchangeData& data,
                   int operations)
    : target_(target),
      data_(std::make_unique<ui::OSExchangeData>(data.provider().Clone())),
      operations_(operations) {}

DeskDrag::~DeskDrag() = default;

void DeskDrag::Move(const gfx::PointF& at, int modifiers) {
  CHECK(!ended_);
  if (!entered_) {
    entered_ = true;
    target_->OnDragEnter(at, operations_, modifiers);
    target_->OnDragDataAvailable(std::move(data_));
  }
  operation_ = ui::PreferredDragOperation(
      target_->OnDragMotion(at, operations_, modifiers));
}

ui::mojom::DragOperation DeskDrag::Release(int modifiers) {
  CHECK(!ended_);
  ended_ = true;
  if (!entered_) {
    return ui::mojom::DragOperation::kNone;
  }
  if (operation_ == ui::mojom::DragOperation::kNone) {
    target_->OnDragLeave();
  } else {
    target_->OnDragDrop(modifiers);
  }
  return operation_;
}

void DeskDrag::Cancel() {
  if (ended_) {
    return;
  }
  ended_ = true;
  operation_ = ui::mojom::DragOperation::kNone;
  if (entered_) {
    target_->OnDragLeave();
  }
}

}  // namespace views
