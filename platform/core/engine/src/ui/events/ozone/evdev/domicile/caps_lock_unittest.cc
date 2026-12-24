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
#include "ui/events/ozone/evdev/keyboard_evdev.h"
#include "ui/events/ozone/layout/stub/stub_keyboard_layout_engine.h"

namespace ui {
namespace {

class EvdevCapsLockTest : public testing::Test {
 protected:
  EvdevCapsLockTest()
      : keyboard_(&modifiers_,
                  &layout_,
                  base::BindRepeating(&EvdevCapsLockTest::Heard,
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

  // Whether Caps Lock was on for the last key event.
  bool On() const { return (flags_ & EF_CAPS_LOCK_ON) != 0; }

 private:
  void Heard(Event* event) { flags_ = event->flags(); }

  base::test::SingleThreadTaskEnvironment task_environment_;
  EventModifiers modifiers_;
  StubKeyboardLayoutEngine layout_;
  int flags_ = 0;
  KeyboardEvdev keyboard_;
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

}  // namespace
}  // namespace ui
