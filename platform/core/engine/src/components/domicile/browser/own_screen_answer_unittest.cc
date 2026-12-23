// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_answer.h"

#include <optional>
#include <string_view>

#include "base/json/json_reader.h"
#include "base/test/values_test_util.h"
#include "base/values.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

wire::ShellQuestion Harbor() {
  return {.first_use = true,
          .id = 7,
          .name = "Harbor",
          .permissions = {{.permission = "screen", .reason = "To record"},
                          {.permission = "programs"}},
          .shell = "github:harbor/shell"};
}

std::optional<wire::ShellAnswer> Answered(std::string_view args) {
  return AnswerFromPage(base::test::ParseJsonList(args), Harbor());
}

TEST(OwnScreenAnswerTest, ThePageReadsTheWholeQuestion) {
  EXPECT_EQ(QuestionForPage(Harbor()), base::test::ParseJsonDict(R"({
    "id": 7,
    "name": "Harbor",
    "shell": "github:harbor/shell",
    "firstUse": true,
    "starting": false,
    "permissions": [
      {"permission": "screen", "reason": "To record"},
      {"permission": "programs"}
    ]
  })"));
}

TEST(OwnScreenAnswerTest, AgreeingAllowsWhatIsSwitchedOn) {
  EXPECT_EQ(Answered(R"([7, "agreed", ["screen"]])"),
            wire::ShellAnswer(wire::ShellAnswerAgreed{.allowed = {"screen"}}));
  EXPECT_EQ(Answered(R"([7, "agreed", []])"),
            wire::ShellAnswer(wire::ShellAnswerAgreed{}));
}

TEST(OwnScreenAnswerTest, DecliningAllowsNothing) {
  EXPECT_EQ(Answered(R"([7, "declined"])"),
            wire::ShellAnswer(wire::ShellAnswerDeclined{}));
}

TEST(OwnScreenAnswerTest, APermissionNobodyAskedForIsNoAnswer) {
  EXPECT_EQ(Answered(R"([7, "agreed", ["screen", "files"]])"), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnotherQuestionsAnswerIsNoAnswer) {
  EXPECT_EQ(Answered(R"([6, "agreed", ["screen"]])"), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswer) {
  for (const std::string_view args :
       {"[]", "[7]", "[7, 1]", R"([7, "agreed"])", R"([7, "agreed", "screen"])",
        R"([7, "agreed", [1]])", R"([7, "unanswered"])"}) {
    EXPECT_EQ(Answered(args), std::nullopt) << args;
  }
}

}  // namespace
}  // namespace domicile
