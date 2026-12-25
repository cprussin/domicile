// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_COMMON_POINTER_BUTTONS_H_
#define COMPONENTS_DOMICILE_COMMON_POINTER_BUTTONS_H_

#include <stdint.h>

#include <optional>

namespace domicile {

// A mouse button going down or up, as a Wayland client hears it.
struct ButtonChange {
  // From Linux's input-event-codes.h.
  uint32_t code;
  bool pressed;

  friend bool operator==(const ButtonChange&, const ButtonChange&) = default;
};

// What a page's pointer event with this `button` and `buttons` says of a
// button: 0 is the primary, 1 the auxiliary and 2 the secondary. Any other
// has no code a client is sent, and a plain move's is -1.
//
// `buttons` says whether it went down, since the event's type doesn't: a page
// hears `pointerdown` for the first button and `pointerup` for the last, and
// a `pointermove` for each in between.
//
// Header only, so Blink's <app> uses it and the tests need no Blink.
inline std::optional<ButtonChange> ButtonChangeOf(int16_t button,
                                                  uint16_t buttons) {
  switch (button) {
    case 0:
      return ButtonChange{.code = 0x110,  // BTN_LEFT
                          .pressed = (buttons & 1) != 0};
    case 1:
      return ButtonChange{.code = 0x112,  // BTN_MIDDLE
                          .pressed = (buttons & 4) != 0};
    case 2:
      return ButtonChange{.code = 0x111,  // BTN_RIGHT
                          .pressed = (buttons & 2) != 0};
    default:
      return std::nullopt;
  }
}

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_COMMON_POINTER_BUTTONS_H_
