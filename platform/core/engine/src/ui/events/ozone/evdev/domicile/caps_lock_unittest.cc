// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include <linux/input-event-codes.h>

#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/event_modifiers.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/keyboard_codes_posix.h"
#include "ui/events/ozone/evdev/keyboard_evdev.h"
#include "ui/events/ozone/layout/stub/stub_keyboard_layout_engine.h"

namespace ui {
namespace {

// The number pad's 7, as xkb has it: Home without Num Lock.
class NumberPadLayout : public StubKeyboardLayoutEngine {
 public:
  bool Lookup(DomCode dom_code,
              int flags,
              DomKey* dom_key,
              KeyboardCode* key_code) const override {
    if (dom_code != DomCode::NUMPAD7) {
      return StubKeyboardLayoutEngine::Lookup(dom_code, flags, dom_key,
                                              key_code);
    }
    const bool digit = (flags & EF_NUM_LOCK_ON) != 0;
    *dom_key = digit ? DomKey::FromCharacter('7') : DomKey::HOME;
    *key_code = digit ? VKEY_NUMPAD7 : VKEY_HOME;
    return true;
  }
};

class EvdevLockKeysTest : public testing::Test {
 protected:
  explicit EvdevLockKeysTest(int lock_flag)
      : lock_flag_(lock_flag),
        keyboard_(&modifiers_,
                  &layout_,
                  base::BindRepeating(&EvdevLockKeysTest::Heard,
                                      base::Unretained(this)),
                  base::DoNothing()) {
    keyboard_.SetAutoRepeatEnabled(false);
  }

  void Key(unsigned int code, bool down) {
    keyboard_.OnKeyChange(code, /*scan_code=*/0, down,
                          /*suppress_auto_repeat=*/true, base::TimeTicks(),
                          /*device_id=*/1, /*flags=*/0);
  }

  void Tap(unsigned int code) {
    Key(code, true);
    Key(code, false);
  }

  // What the last key event typed, once `code` is tapped.
  DomKey Typed(unsigned int code) {
    Tap(code);
    return typed_;
  }

  // Whether the lock was on for the last key event.
  bool On() const { return (flags_ & lock_flag_) != 0; }

 private:
  void Heard(Event* event) {
    flags_ = event->flags();
    typed_ = event->AsKeyEvent()->GetDomKey();
  }

  const int lock_flag_;

  base::test::SingleThreadTaskEnvironment task_environment_;
  EventModifiers modifiers_;
  NumberPadLayout layout_;
  int flags_ = 0;
  DomKey typed_ = DomKey::NONE;
  KeyboardEvdev keyboard_;
};

class EvdevCapsLockTest : public EvdevLockKeysTest {
 protected:
  EvdevCapsLockTest() : EvdevLockKeysTest(EF_CAPS_LOCK_ON) {}
};

class EvdevNumLockTest : public EvdevLockKeysTest {
 protected:
  EvdevNumLockTest() : EvdevLockKeysTest(EF_NUM_LOCK_ON) {}
};

TEST_F(EvdevCapsLockTest, EachPressTurnsItOnOrOff) {
  Tap(KEY_A);
  EXPECT_FALSE(On());

  Tap(KEY_CAPSLOCK);
  Tap(KEY_A);
  EXPECT_TRUE(On());

  Tap(KEY_CAPSLOCK);
  Tap(KEY_A);
  EXPECT_FALSE(On());
}

TEST_F(EvdevCapsLockTest, ItTurnsOnAsTheKeyGoesDown) {
  Key(KEY_CAPSLOCK, true);
  Tap(KEY_A);
  EXPECT_TRUE(On());

  Key(KEY_CAPSLOCK, false);
  Tap(KEY_A);
  EXPECT_TRUE(On());
}

TEST_F(EvdevNumLockTest, EachPressTurnsTheNumberPadsDigitsOnOrOff) {
  EXPECT_EQ(Typed(KEY_KP7), DomKey::HOME);
  EXPECT_FALSE(On());

  Tap(KEY_NUMLOCK);
  EXPECT_EQ(Typed(KEY_KP7), DomKey::FromCharacter('7'));
  EXPECT_TRUE(On());

  Tap(KEY_NUMLOCK);
  EXPECT_EQ(Typed(KEY_KP7), DomKey::HOME);
  EXPECT_FALSE(On());
}

}  // namespace
}  // namespace ui
