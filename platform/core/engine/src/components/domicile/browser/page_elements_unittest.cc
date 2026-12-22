// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_elements.h"

#include <cstdint>
#include <limits>
#include <string>
#include <string_view>

#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

mojom::PageElementPtr Button() {
  return mojom::PageElement::New(7, "button", "Buy now", "button",
                                 gfx::RectF(1, 2, 3, 4));
}

mojom::PointedElementPtr PointedButton() {
  auto pointed = mojom::PointedElement::New();
  pointed->element = Button();
  pointed->selectors = {"#buy"};
  return pointed;
}

TEST(PageElementsTest, AnElementWithinTheLimitsIsTaken) {
  mojom::PointedElementPtr pointed = PointedButton();
  EXPECT_TRUE(IsAllowed(*pointed));

  pointed->element->name = std::string(mojom::kMaxPageElementName, 'a');
  for (uint32_t i = 0; i < mojom::kMaxPageElementAncestors; ++i) {
    pointed->ancestors.push_back(Button());
  }
  pointed->selectors.assign(
      mojom::kMaxPageElementSelectors,
      std::string(mojom::kMaxPageElementSelector, 'a'));
  EXPECT_TRUE(IsAllowed(*pointed));
}

TEST(PageElementsTest, AnElementNotLaidOutHasAnEmptyBox) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->element->box = gfx::RectF();
  EXPECT_TRUE(IsAllowed(*pointed));
}

TEST(PageElementsTest, TextPastItsLimitIsRefused) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->element->name = std::string(mojom::kMaxPageElementName + 1, 'a');
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed = PointedButton();
  pointed->element->role = std::string(mojom::kMaxPageElementRole + 1, 'a');
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed = PointedButton();
  pointed->element->tag = std::string(mojom::kMaxPageElementTag + 1, 'a');
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed = PointedButton();
  pointed->selectors = {std::string(mojom::kMaxPageElementSelector + 1, 'a')};
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed = PointedButton();
  pointed->similar = std::string(mojom::kMaxPageElementSelector + 1, 'a');
  EXPECT_FALSE(IsAllowed(*pointed));
}

TEST(PageElementsTest, TextThatIsNotUtf8IsRefused) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->element->name = "\xff";
  EXPECT_FALSE(IsAllowed(*pointed));
}

// A shell may put a selector in front of a rule's block.
TEST(PageElementsTest, ASelectorThatIsNotEscapedIsRefused) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->selectors = {"[name=\"\\7b \"]"};
  EXPECT_TRUE(IsAllowed(*pointed));

  for (const std::string_view raw :
       {"a{}", "a}b", "a\nb", "a\u202Eb", "a\xff"}) {
    pointed = PointedButton();
    pointed->selectors = {std::string(raw)};
    EXPECT_FALSE(IsAllowed(*pointed)) << raw;

    pointed = PointedButton();
    pointed->similar = std::string(raw);
    EXPECT_FALSE(IsAllowed(*pointed)) << raw;
  }
}

TEST(PageElementsTest, MoreThanTheLimitsIsRefused) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->selectors.assign(mojom::kMaxPageElementSelectors + 1, "a");
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed = PointedButton();
  for (uint32_t i = 0; i <= mojom::kMaxPageElementAncestors; ++i) {
    pointed->ancestors.push_back(Button());
  }
  EXPECT_FALSE(IsAllowed(*pointed));
}

TEST(PageElementsTest, AnAncestorIsHeldToTheSameLimits) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->ancestors.push_back(Button());
  pointed->ancestors[0]->ref = 0;
  EXPECT_FALSE(IsAllowed(*pointed));
}

TEST(PageElementsTest, ABoxWithNoPlaceIsRefused) {
  mojom::PointedElementPtr pointed = PointedButton();
  pointed->element->box =
      gfx::RectF(std::numeric_limits<float>::quiet_NaN(), 0, 1, 1);
  EXPECT_FALSE(IsAllowed(*pointed));

  pointed->element->box =
      gfx::RectF(0, 0, std::numeric_limits<float>::infinity(), 1);
  EXPECT_FALSE(IsAllowed(*pointed));
}

TEST(PageElementsTest, OutlinesAreHeldToTheirLimits) {
  auto outlines = mojom::PageOutlines::New();
  EXPECT_TRUE(IsAllowed(*outlines));

  for (uint32_t i = 0; i < mojom::kMaxOutlinedElements; ++i) {
    outlines->elements.push_back(
        mojom::ElementOutline::New(7, gfx::RectF(1, 2, 3, 4)));
  }
  EXPECT_TRUE(IsAllowed(*outlines));
  outlines->elements.push_back(
      mojom::ElementOutline::New(7, gfx::RectF(1, 2, 3, 4)));
  EXPECT_FALSE(IsAllowed(*outlines));
}

TEST(PageElementsTest, OutlinedMatchesAreHeldToTheirLimits) {
  auto outlines = mojom::PageOutlines::New();
  outlines->matches.assign(mojom::kMaxOutlinedMatches, gfx::RectF(1, 2, 3, 4));
  outlines->total = mojom::kMaxOutlinedMatches;
  EXPECT_TRUE(IsAllowed(*outlines));
  // Fewer in all than in view.
  outlines->total = 1;
  EXPECT_FALSE(IsAllowed(*outlines));

  outlines->matches.push_back(gfx::RectF(1, 2, 3, 4));
  outlines->total = mojom::kMaxOutlinedMatches + 1;
  EXPECT_FALSE(IsAllowed(*outlines));
}

}  // namespace
}  // namespace domicile
