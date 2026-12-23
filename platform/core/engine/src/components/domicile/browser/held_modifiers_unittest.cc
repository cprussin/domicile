// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/held_modifiers.h"

#include "base/time/time.h"
#include "components/input/native_web_keyboard_event.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "ui/events/keycodes/dom/dom_key.h"

namespace domicile {
namespace {

using blink::WebInputEvent;

Modifiers Held(WebInputEvent::Type type, ui::DomKey key, int modifiers) {
  input::NativeWebKeyboardEvent event(type, modifiers, base::TimeTicks());
  event.dom_key = key;
  return HeldModifiers(event);
}

TEST(HeldModifiersTest, EachModifierIsRead) {
  const ui::DomKey key = ui::DomKey::FromCharacter('a');
  constexpr WebInputEvent::Type kDown = WebInputEvent::Type::kRawKeyDown;
  EXPECT_EQ(Held(kDown, key, 0), Modifiers());
  EXPECT_EQ(Held(kDown, key, WebInputEvent::kAltKey), Modifiers{.alt = true});
  EXPECT_EQ(Held(kDown, key, WebInputEvent::kControlKey),
            Modifiers{.ctrl = true});
  EXPECT_EQ(Held(kDown, key, WebInputEvent::kShiftKey),
            Modifiers{.shift = true});
  EXPECT_EQ(Held(kDown, key, WebInputEvent::kMetaKey), Modifiers{.meta = true});
}

// Chromium on Wayland reports it still held.
TEST(HeldModifiersTest, MetaIsNotHeldOnceItsKeyComesUp) {
  EXPECT_EQ(Held(WebInputEvent::Type::kKeyUp, ui::DomKey::META,
                 WebInputEvent::kMetaKey | WebInputEvent::kShiftKey),
            Modifiers{.shift = true});
  EXPECT_EQ(Held(WebInputEvent::Type::kKeyUp, ui::DomKey::FromCharacter('a'),
                 WebInputEvent::kMetaKey),
            Modifiers{.meta = true});
}

}  // namespace
}  // namespace domicile
