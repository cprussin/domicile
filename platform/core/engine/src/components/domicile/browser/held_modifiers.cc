// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/held_modifiers.h"

#include "components/input/native_web_keyboard_event.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "ui/events/keycodes/dom/dom_key.h"

namespace domicile {

Modifiers HeldModifiers(const input::NativeWebKeyboardEvent& event) {
  const int modifiers = event.GetModifiers();
  // Chromium on Wayland reports a release of Meta with Meta still held.
  const bool meta_came_up =
      event.GetType() == blink::WebInputEvent::Type::kKeyUp &&
      ui::DomKey(event.dom_key) == ui::DomKey::META;
  return Modifiers{
      .alt = (modifiers & blink::WebInputEvent::kAltKey) != 0,
      .ctrl = (modifiers & blink::WebInputEvent::kControlKey) != 0,
      .shift = (modifiers & blink::WebInputEvent::kShiftKey) != 0,
      .meta =
          (modifiers & blink::WebInputEvent::kMetaKey) != 0 && !meta_came_up,
  };
}

}  // namespace domicile
