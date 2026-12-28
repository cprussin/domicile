// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/web_view_turns.h"

#include <map>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/test/task_environment.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using enum WebViewQuestion;

class WebViewTurnsTest : public testing::Test {
 protected:
  // Asks `name`, which lands in `shown_`, or in `dropped_` if it never shows.
  void Ask(WebViewQuestion question, int asker, const std::string& name) {
    base::ScopedClosureRunner dropped(
        base::BindOnce([](std::vector<std::string>* names,
                          const std::string& name) { names->push_back(name); },
                       &dropped_, name));
    turns_.Ask(
        question, asker,
        base::BindOnce(
            [](WebViewTurnsTest* test, const std::string& name,
               base::ScopedClosureRunner dropped, base::OnceClosure answered) {
              std::ignore = dropped.Release();
              test->shown_.push_back(name);
              test->up_[name] = std::move(answered);
            },
            this, name, std::move(dropped)));
  }

  // The user answers `name`, and the next one gets its turn.
  void Answer(const std::string& name) {
    std::move(up_[name]).Run();
    environment_.RunUntilIdle();
  }

  using Names = std::vector<std::string>;

  base::test::SingleThreadTaskEnvironment environment_;
  Names shown_;
  Names dropped_;
  std::map<std::string, base::OnceClosure> up_;
  WebViewTurns turns_;
  const int one_ = turns_.Join();
  const int two_ = turns_.Join();
  const int three_ = turns_.Join();
};

TEST_F(WebViewTurnsTest, ASecondPagesQuestionWaitsForTheFirstsAnswer) {
  Ask(kPermission, one_, "first");
  Ask(kPermission, two_, "second");
  Ask(kPermission, three_, "third");
  EXPECT_EQ(shown_, Names({"first"}));
  EXPECT_TRUE(turns_.IsUp(kPermission, one_));
  EXPECT_FALSE(turns_.IsUp(kPermission, two_));

  Answer("first");
  EXPECT_EQ(shown_, Names({"first", "second"}));
  Answer("second");
  EXPECT_EQ(shown_, Names({"first", "second", "third"}));
  EXPECT_EQ(dropped_, Names());
}

TEST_F(WebViewTurnsTest, QuestionsOfOtherKindsDoNotWait) {
  Ask(kPermission, one_, "permission");
  Ask(kDialog, two_, "dialog");
  EXPECT_EQ(shown_, Names({"permission", "dialog"}));
}

TEST_F(WebViewTurnsTest, OnlyThePageWhoseQuestionIsUpTakesItOff) {
  Ask(kDialog, one_, "first");
  Ask(kDialog, two_, "second");
  EXPECT_FALSE(turns_.Withdraw(kDialog, two_));
  EXPECT_EQ(dropped_, Names({"second"}));
  Ask(kDialog, three_, "third");

  EXPECT_TRUE(turns_.Withdraw(kDialog, one_));
  environment_.RunUntilIdle();
  EXPECT_EQ(shown_, Names({"first", "third"}));

  // The element's own answer to what was taken off ends nothing.
  Ask(kDialog, two_, "fourth");
  Answer("first");
  EXPECT_EQ(shown_, Names({"first", "third"}));
}

TEST_F(WebViewTurnsTest, APagesNewQuestionTakesThePlaceOfItsLast) {
  Ask(kExternalApp, one_, "first");
  Ask(kExternalApp, two_, "waiting");
  Ask(kExternalApp, one_, "first again");
  Ask(kExternalApp, two_, "waiting again");
  EXPECT_EQ(shown_, Names({"first", "first again"}));
  EXPECT_EQ(dropped_, Names({"waiting"}));

  Answer("first");
  EXPECT_EQ(shown_, Names({"first", "first again"}));
  Answer("first again");
  EXPECT_EQ(shown_, Names({"first", "first again", "waiting again"}));
}

TEST_F(WebViewTurnsTest, QuestionsWithNumbersOfTheirOwnWait) {
  // As one page's prompts, each with a number of its own.
  Ask(kPrompt, one_, "first");
  Ask(kPrompt, two_, "second");
  Ask(kPrompt, three_, "third");
  EXPECT_EQ(shown_, Names({"first"}));

  // One withdrawn as it waits is never shown, and leaves the open one alone.
  EXPECT_FALSE(turns_.Withdraw(kPrompt, two_));
  EXPECT_EQ(dropped_, Names({"second"}));
  EXPECT_TRUE(turns_.IsUp(kPrompt, one_));

  Answer("first");
  EXPECT_EQ(shown_, Names({"first", "third"}));
  // An answered one has nothing to withdraw.
  EXPECT_FALSE(turns_.Withdraw(kPrompt, one_));
  EXPECT_TRUE(turns_.IsUp(kPrompt, three_));
}

TEST_F(WebViewTurnsTest, APickerTakesAnotherPagesPlace) {
  Ask(kPicker, one_, "first");
  Ask(kPicker, two_, "second");
  EXPECT_EQ(shown_, Names({"first", "second"}));
  EXPECT_FALSE(turns_.Withdraw(kPicker, one_));
  EXPECT_TRUE(turns_.IsUp(kPicker, two_));
}

TEST_F(WebViewTurnsTest, ADroppedQuestionIsAnAnsweredOne) {
  Ask(kSignIn, one_, "first");
  Ask(kSignIn, two_, "second");
  up_.clear();
  // Not at once: the element that dropped it may be going.
  EXPECT_EQ(shown_, Names({"first"}));
  environment_.RunUntilIdle();
  EXPECT_EQ(shown_, Names({"first", "second"}));
}

}  // namespace
}  // namespace domicile
