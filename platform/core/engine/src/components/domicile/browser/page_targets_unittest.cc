// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_targets.h"

#include <optional>
#include <vector>

#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "third_party/blink/public/common/input/web_pointer_properties.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/vector2d.h"

namespace domicile {
namespace {

using Button = blink::WebPointerProperties::Button;
using Type = blink::WebInputEvent::Type;

TEST(PageTargetsTest, ARefNamesAnElementOfTheMainFrameByItsNode) {
  const TargetElement element{.frame = std::nullopt, .node = 42};
  EXPECT_EQ(RefOf(element), "42");
  EXPECT_EQ(ElementFor("42"), element);
}

TEST(PageTargetsTest, ARefNamesAnElementOfAnIframeByBoth) {
  const TargetElement element{.frame = 7, .node = 42};
  EXPECT_EQ(RefOf(element), "7:42");
  EXPECT_EQ(ElementFor("7:42"), element);
}

TEST(PageTargetsTest, NothingElseIsARef) {
  for (const char* ref : {"", ":", "a", "0", "-1", "+1", " 1", "01",
                          "7:", ":42", "7:42:1", "1.5", "99999999999"}) {
    EXPECT_EQ(ElementFor(ref), std::nullopt) << ref;
  }
}

TEST(PageTargetsTest, APressMovesThenPressesTheMainButton) {
  const std::vector<blink::WebMouseEvent> press =
      PressAt(gfx::PointF(10, 20), gfx::Vector2d(100, 200), false);
  ASSERT_EQ(press.size(), 3u);
  EXPECT_EQ(press[0].GetType(), Type::kMouseMove);
  EXPECT_EQ(press[1].GetType(), Type::kMouseDown);
  EXPECT_EQ(press[2].GetType(), Type::kMouseUp);
  for (const blink::WebMouseEvent& event : press) {
    EXPECT_EQ(event.PositionInWidget(), gfx::PointF(10, 20));
    EXPECT_EQ(event.PositionInScreen(), gfx::PointF(110, 220));
    EXPECT_FALSE(event.GetModifiers() & blink::WebInputEvent::kControlKey);
  }
  EXPECT_EQ(press[0].button, Button::kNoButton);
  EXPECT_EQ(press[1].button, Button::kLeft);
  EXPECT_EQ(press[1].click_count, 1);
  EXPECT_TRUE(press[1].GetModifiers() & blink::WebInputEvent::kLeftButtonDown);
  EXPECT_EQ(press[2].button, Button::kLeft);
  EXPECT_EQ(press[2].click_count, 1);
  EXPECT_FALSE(press[2].GetModifiers() & blink::WebInputEvent::kLeftButtonDown);
}

TEST(PageTargetsTest, APressForANewWindowHoldsCtrl) {
  const std::vector<blink::WebMouseEvent> press =
      PressAt(gfx::PointF(10, 20), gfx::Vector2d(), true);
  ASSERT_EQ(press.size(), 3u);
  for (const blink::WebMouseEvent& event : press) {
    EXPECT_TRUE(event.GetModifiers() & blink::WebInputEvent::kControlKey);
  }
}

}  // namespace
}  // namespace domicile
