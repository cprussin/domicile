// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_input.h"

#include "base/time/time.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/events/pointer_details.h"
#include "ui/events/types/event_type.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/point_f.h"

namespace domicile {
namespace {

const base::TimeTicks kDrawn = base::TimeTicks() + base::Seconds(10);
const base::TimeTicks kRead = kDrawn + OwnScreenInput::kUnread;
const base::TimeTicks kUnread = kRead - base::Milliseconds(1);

ui::KeyEvent Enter(ui::EventType type, int flags = ui::EF_NONE) {
  return ui::KeyEvent(type, ui::VKEY_RETURN, ui::DomCode::ENTER, flags,
                      ui::DomKey::ENTER, base::TimeTicks());
}

ui::MouseEvent Mouse(ui::EventType type,
                     int button = ui::EF_LEFT_MOUSE_BUTTON) {
  return ui::MouseEvent(type, gfx::PointF(), gfx::PointF(), base::TimeTicks(),
                        button, button);
}

ui::TouchEvent Touch(ui::EventType type, ui::PointerId id) {
  return ui::TouchEvent(
      type, gfx::Point(), base::TimeTicks(),
      ui::PointerDetails(ui::EventPointerType::kTouch, id));
}

class OwnScreenInputTest : public testing::Test {
 protected:
  bool Passes(const ui::Event& event, base::TimeTicks now) {
    return input_.Passes(event, /*at_screen=*/true, now);
  }

  OwnScreenInput input_;
};

TEST_F(OwnScreenInputTest, NothingReachesTheShell) {
  input_.Drawn(kDrawn);

  for (const ui::EventType type :
       {ui::EventType::kMousePressed, ui::EventType::kMouseReleased,
        ui::EventType::kMouseMoved}) {
    EXPECT_FALSE(input_.Passes(Mouse(type), /*at_screen=*/false, kRead));
  }
  EXPECT_FALSE(input_.Passes(Enter(ui::EventType::kKeyPressed),
                             /*at_screen=*/false, kRead));
}

TEST_F(OwnScreenInputTest, AClickOnceReadAnswers) {
  input_.Drawn(kDrawn);

  EXPECT_TRUE(Passes(Mouse(ui::EventType::kMousePressed), kRead));
  EXPECT_TRUE(Passes(Mouse(ui::EventType::kMouseReleased), kRead));
}

TEST_F(OwnScreenInputTest, AClickOnAScreenNotDrawnYetIsDropped) {
  EXPECT_TRUE(Passes(Mouse(ui::EventType::kMouseMoved, ui::EF_NONE), kRead));
  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMousePressed), kRead));
  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMouseReleased), kRead));
}

TEST_F(OwnScreenInputTest, ADoubleClicksSecondClickIsDropped) {
  input_.Drawn(kDrawn);

  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMousePressed), kUnread));
  // Let go once it could be read, which still is no answer.
  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMouseDragged), kRead));
  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMouseReleased), kRead));
}

TEST_F(OwnScreenInputTest, AnotherButtonsReleaseIsItsOwn) {
  input_.Drawn(kDrawn);

  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMousePressed), kUnread));
  EXPECT_TRUE(Passes(
      Mouse(ui::EventType::kMousePressed, ui::EF_RIGHT_MOUSE_BUTTON), kRead));
  EXPECT_FALSE(Passes(Mouse(ui::EventType::kMouseReleased), kRead));
  EXPECT_TRUE(Passes(
      Mouse(ui::EventType::kMouseReleased, ui::EF_RIGHT_MOUSE_BUTTON), kRead));
}

TEST_F(OwnScreenInputTest, AnEnterHeldFromBeforeNeverAnswers) {
  input_.Drawn(kDrawn);

  EXPECT_FALSE(
      Passes(Enter(ui::EventType::kKeyPressed, ui::EF_IS_REPEAT), kRead));
  EXPECT_FALSE(Passes(Enter(ui::EventType::kKeyReleased), kRead));
  EXPECT_TRUE(Passes(Enter(ui::EventType::kKeyPressed), kRead));
  EXPECT_TRUE(
      Passes(Enter(ui::EventType::kKeyPressed, ui::EF_IS_REPEAT), kRead));
  EXPECT_TRUE(Passes(Enter(ui::EventType::kKeyReleased), kRead));
}

TEST_F(OwnScreenInputTest, AFingerDownTooSoonIsDroppedWhole) {
  input_.Drawn(kDrawn);

  EXPECT_FALSE(Passes(Touch(ui::EventType::kTouchPressed, 1), kUnread));
  EXPECT_TRUE(Passes(Touch(ui::EventType::kTouchPressed, 2), kRead));
  EXPECT_FALSE(Passes(Touch(ui::EventType::kTouchMoved, 1), kRead));
  EXPECT_TRUE(Passes(Touch(ui::EventType::kTouchMoved, 2), kRead));
  EXPECT_FALSE(Passes(Touch(ui::EventType::kTouchReleased, 1), kRead));
  EXPECT_TRUE(Passes(Touch(ui::EventType::kTouchReleased, 2), kRead));
}

}  // namespace
}  // namespace domicile
