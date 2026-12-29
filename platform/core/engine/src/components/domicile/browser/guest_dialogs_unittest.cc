// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/guest_dialogs.h"

#include <optional>
#include <string>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/test/bind.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

// What a dialog's page was told: OK or Cancel, and a prompt's text.
using Result = std::optional<std::pair<bool, std::u16string>>;

// A page's dialog: records what it was told in `result`.
GuestDialogs::Closed Page(Result& result) {
  return base::BindOnce(
      [](Result* result, bool accepted, const std::u16string& user_input) {
        *result = std::make_pair(accepted, user_input);
      },
      &result);
}

// What the shell shows for `alert("hey")`.
GuestDialogs::Shown Alert() {
  return {.type = mojom::WebViewDialogType::kAlert, .message = u"hey"};
}

// The shell: keeps the answer callback in `answer`.
GuestDialogs::Show Shell(GuestDialogs::Closed& answer) {
  return base::BindOnce(
      [](GuestDialogs::Closed* answer, GuestDialogs::Closed given) {
        *answer = std::move(given);
      },
      &answer);
}

TEST(GuestDialogsTest, TheShellsAnswerReachesThePage) {
  GuestDialogs dialogs;
  Result result;
  GuestDialogs::Closed answer;
  EXPECT_TRUE(dialogs.Open(Alert(), Page(result), Shell(answer)));
  EXPECT_FALSE(result);
  std::move(answer).Run(true, u"typed");
  EXPECT_EQ(result, std::make_pair(true, std::u16string(u"typed")));
}

// A page in another process can open one while the first is up. The shell
// shows one at a time, so the second is refused for content to dismiss.
TEST(GuestDialogsTest, ASecondDialogIsRefusedWhileOneIsOpen) {
  GuestDialogs dialogs;
  Result first;
  GuestDialogs::Closed first_answer;
  dialogs.Open(Alert(), Page(first), Shell(first_answer));
  Result second;
  GuestDialogs::Closed second_answer;
  EXPECT_FALSE(dialogs.Open(Alert(), Page(second), Shell(second_answer)));
  EXPECT_FALSE(second_answer);
}

TEST(GuestDialogsTest, AnotherDialogMayOpenOnceOneIsAnswered) {
  GuestDialogs dialogs;
  Result first;
  GuestDialogs::Closed first_answer;
  dialogs.Open(Alert(), Page(first), Shell(first_answer));
  std::move(first_answer).Run(false, u"");
  Result second;
  GuestDialogs::Closed second_answer;
  EXPECT_TRUE(dialogs.Open(Alert(), Page(second), Shell(second_answer)));
}

// Content cancels a dialog as its page goes, and an agent answers one as the
// shell would.
TEST(GuestDialogsTest, AnAnswerInTheShellsPlaceReachesThePage) {
  GuestDialogs dialogs;
  Result result;
  GuestDialogs::Closed answer;
  dialogs.Open(Alert(), Page(result), Shell(answer));
  EXPECT_TRUE(dialogs.Answer(true, u"typed"));
  EXPECT_EQ(result, std::make_pair(true, std::u16string(u"typed")));
}

// A window asked to close again waits for its page's unload question, and for
// no other dialog.
TEST(GuestDialogsTest, OnlyAnUnansweredUnloadQuestionAsksToUnload) {
  GuestDialogs dialogs;
  EXPECT_FALSE(dialogs.IsAskingToUnload());
  Result unload;
  GuestDialogs::Closed unload_answer;
  EXPECT_TRUE(
      dialogs.OpenUnload(std::nullopt, Page(unload), Shell(unload_answer)));
  EXPECT_TRUE(dialogs.IsAskingToUnload());
  std::move(unload_answer).Run(false, u"");
  EXPECT_FALSE(dialogs.IsAskingToUnload());
  Result alert;
  GuestDialogs::Closed alert_answer;
  EXPECT_TRUE(dialogs.Open(std::nullopt, Page(alert), Shell(alert_answer)));
  EXPECT_FALSE(dialogs.IsAskingToUnload());
}

// A window closed while its page asks about a reload closes with the page, and
// stays if it stays.
TEST(GuestDialogsTest, WhatWaitsForThePageToLeaveRunsOnlyIfItDoes) {
  GuestDialogs dialogs;
  bool left = false;
  Result staying;
  GuestDialogs::Closed stay;
  dialogs.OpenUnload(std::nullopt, Page(staying), Shell(stay));
  dialogs.WhenItLeaves(base::BindLambdaForTesting([&] { left = true; }));
  std::move(stay).Run(false, u"");
  EXPECT_FALSE(left);

  Result leaving;
  GuestDialogs::Closed leave;
  dialogs.OpenUnload(std::nullopt, Page(leaving), Shell(leave));
  std::move(leave).Run(true, u"");
  EXPECT_FALSE(left);

  dialogs.OpenUnload(std::nullopt, Page(leaving), Shell(leave));
  dialogs.WhenItLeaves(base::BindLambdaForTesting([&] {
    EXPECT_EQ(leaving, std::make_pair(true, std::u16string()));
    left = true;
  }));
  std::move(leave).Run(true, u"");
  EXPECT_TRUE(left);
}

// The caller withdraws the shell's dialog only when one was open.
TEST(GuestDialogsTest, AnAnswerWithNothingOpenSaysSo) {
  GuestDialogs dialogs;
  EXPECT_FALSE(dialogs.Answer(false, u""));
}

// The shell may answer a dialog after the page navigated away from it, or an
// agent answered it. That answer must not close the next dialog.
TEST(GuestDialogsTest, AnAnswerToAnAnsweredDialogIsIgnored) {
  GuestDialogs dialogs;
  Result first;
  GuestDialogs::Closed first_answer;
  dialogs.Open(Alert(), Page(first), Shell(first_answer));
  dialogs.Answer(false, u"");
  Result second;
  GuestDialogs::Closed second_answer;
  dialogs.Open(Alert(), Page(second), Shell(second_answer));
  std::move(first_answer).Run(true, u"late");
  EXPECT_EQ(first, std::make_pair(false, std::u16string()));
  EXPECT_FALSE(second);
}

TEST(GuestDialogsTest, SaysWhatTheShellShowsUntilItIsAnswered) {
  GuestDialogs dialogs;
  EXPECT_FALSE(dialogs.shown());
  Result result;
  GuestDialogs::Closed answer;
  dialogs.Open(Alert(), Page(result), Shell(answer));
  ASSERT_TRUE(dialogs.shown());
  EXPECT_EQ(dialogs.shown()->message, u"hey");
  std::move(answer).Run(true, u"");
  EXPECT_FALSE(dialogs.shown());
}

// Nothing tells an agent of it: the app answers within its own handler.
TEST(GuestDialogsTest, ADialogAnAppAnswersIsNotShown) {
  GuestDialogs dialogs;
  Result result;
  GuestDialogs::Closed answer;
  EXPECT_TRUE(dialogs.Open(std::nullopt, Page(result), Shell(answer)));
  EXPECT_FALSE(dialogs.shown());
  EXPECT_TRUE(dialogs.Answer(false, u""));
}

}  // namespace
}  // namespace domicile
