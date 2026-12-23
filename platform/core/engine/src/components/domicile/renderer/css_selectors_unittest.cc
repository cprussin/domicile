// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/renderer/css_selectors.h"

#include <string>
#include <vector>

#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::ElementsAre;
using ::testing::IsEmpty;

TEST(CssSelectorsTest, AnIdentifierIsWrittenAsItIs) {
  EXPECT_EQ(CssIdentifier("sign-in_2"), "sign-in_2");
}

TEST(CssSelectorsTest, AnIdentifierEscapesWhatWouldEndIt) {
  EXPECT_EQ(CssIdentifier("a.b c>d"), "a\\.b\\ c\\>d");
  EXPECT_EQ(CssIdentifier("a\\b\"c"), "a\\\\b\\\"c");
}

TEST(CssSelectorsTest, AnIdentifierEscapesALeadingDigitAndALoneDash) {
  EXPECT_EQ(CssIdentifier("1st"), "\\31 st");
  EXPECT_EQ(CssIdentifier("-1st"), "-\\31 st");
  EXPECT_EQ(CssIdentifier("-"), "\\-");
}

TEST(CssSelectorsTest, AnIdentifierKeepsLettersOfEveryScript) {
  EXPECT_EQ(CssIdentifier("naïve-日本"), "naïve-日本");
}

TEST(CssSelectorsTest, NoControlCharacterIsLeftInASelector) {
  EXPECT_EQ(CssIdentifier("a\nb\x7f"), "a\\a b\\7f ");
  EXPECT_EQ(CssIdentifier(std::string("a\0b", 3)), "a\uFFFDb");
  EXPECT_EQ(CssString("a\r\nb"), "\"a\\d \\a b\"");
}

TEST(CssSelectorsTest, AStringEscapesWhatWouldEndIt) {
  EXPECT_EQ(CssString("say \"hi\" \\ 'yo'"), "\"say \\\"hi\\\" \\\\ 'yo'\"");
}

TEST(CssSelectorsTest, WritesABraceAsItsHexEscape) {
  EXPECT_EQ(CssIdentifier("a{b}"), "a\\7b b\\7d ");
  EXPECT_EQ(CssString("{a}"), "\"\\7b a\\7d \"");
}

// A direction override or a line separator would show a selector as something
// it is not, or on two lines.
TEST(CssSelectorsTest, NoInvisibleFormattingIsLeftInASelector) {
  EXPECT_EQ(CssIdentifier("a\u202Eb"), "a\\202e b");
  EXPECT_EQ(CssString("a\u2028b\u0085"), "\"a\\2028 b\\85 \"");
}

TEST(CssSelectorsTest, ATagNoSelectorCanNameIsAnyElement) {
  EXPECT_EQ(CssTag("div"), "div");
  EXPECT_EQ(CssTag("my-card"), "my-card");
  EXPECT_EQ(CssTag("svg:path"), "*");
  EXPECT_EQ(CssTag("linearGradient"), "*");
  EXPECT_EQ(CssTag(""), "*");
}

TEST(CssSelectorsTest, TheSteadiestSelectorComesFirst) {
  EXPECT_THAT(
      SelectorCandidates({.tag = "button",
                          .id = "buy",
                          .attributes = {{"data-testid", "buy-button"},
                                         {"name", "buy"},
                                         {"aria-label", "Buy now"}},
                          .classes = {"primary", "wide"}}),
      ElementsAre("#buy", "[data-testid=\"buy-button\"]",
                  "button[name=\"buy\"]", "button[aria-label=\"Buy now\"]",
                  "button.primary", "button.wide", "button.primary.wide"));
}

TEST(CssSelectorsTest, AnElementWithNothingToNameItHasNoCandidate) {
  EXPECT_THAT(SelectorCandidates({.tag = "div"}), IsEmpty());
}

TEST(CssSelectorsTest, OnlyTheFirstClassesAreTried) {
  SelectorTraits traits{.tag = "p"};
  for (int i = 0; i < 100; ++i) {
    traits.classes.push_back("c" + std::to_string(i));
  }
  // Each alone, then all together.
  EXPECT_EQ(SelectorCandidates(traits).size(), 9u);
}

TEST(CssSelectorsTest, ASelectorForTheLikesPrefersEveryClass) {
  EXPECT_THAT(SimilarCandidates({.tag = "li",
                                 .id = "first",
                                 .attributes = {{"data-testid", "row"},
                                                {"aria-label", "One"}},
                                 .classes = {"row", "ad"}}),
              ElementsAre("[data-testid=\"row\"]", "li.row.ad", "li.row",
                          "li.ad"));
}

TEST(CssSelectorsTest, APathGoesDownFromItsAnchor) {
  const std::vector<SelectorStep> steps = {{.tag = "ul", .place = 2},
                                           {.tag = "li", .place = 5}};
  EXPECT_EQ(SelectorPath("#list", steps),
            "#list > ul:nth-child(2) > li:nth-child(5)");
  EXPECT_EQ(SelectorPath(":root", {}), ":root");
}

}  // namespace
}  // namespace domicile
