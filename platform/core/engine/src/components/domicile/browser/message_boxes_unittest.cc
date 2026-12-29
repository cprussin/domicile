// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/message_boxes.h"

#include <string>
#include <tuple>
#include <utility>

#include "base/test/test_future.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using Answer = base::test::TestFuture<int, bool>;

ElectronDeskMessageBox Box(const std::string& message, int buttons) {
  return {.message_box = R"({"message":")" + message + R"("})",
          .buttons = buttons,
          .cancel_id = buttons - 1};
}

TEST(MessageBoxesTest, TheFirstAskedShowsUntilItIsAnswered) {
  MessageBoxes boxes;
  EXPECT_TRUE(boxes.empty());
  EXPECT_EQ(boxes.Shown(), "");

  Answer first;
  Answer second;
  EXPECT_TRUE(boxes.Ask(Box("Quit?", 3), first.GetCallback()));
  EXPECT_FALSE(boxes.Ask(Box("Save?", 1), second.GetCallback()));
  EXPECT_EQ(boxes.Shown(), R"({"id":1,"message":"Quit?"})");

  auto answered = boxes.Answer(1, 2);
  ASSERT_TRUE(answered.has_value());
  std::move(*answered).Run(2, true);
  EXPECT_EQ(first.Take(), std::tuple(2, true));
  EXPECT_FALSE(second.IsReady());
  EXPECT_EQ(boxes.Shown(), R"({"id":2,"message":"Save?"})");
}

TEST(MessageBoxesTest, AnAnswerToABoxAnsweredAlreadyLeavesTheNextOne) {
  MessageBoxes boxes;
  Answer first;
  Answer second;
  boxes.Ask(Box("Quit?", 3), first.GetCallback());
  boxes.Ask(Box("Save?", 3), second.GetCallback());
  ASSERT_TRUE(boxes.Answer(1, 2).has_value());

  EXPECT_EQ(boxes.Answer(1, 2).error(), "it shows box 2, not box 1");
  EXPECT_EQ(boxes.Shown(), R"({"id":2,"message":"Save?"})");
}

TEST(MessageBoxesTest, AnAnswerWithNoSuchButtonLeavesTheBox) {
  MessageBoxes boxes;
  Answer answer;
  boxes.Ask(Box("Save?", 1), answer.GetCallback());

  EXPECT_EQ(boxes.Answer(1, 1).error(), "its box has no button 1");
  EXPECT_EQ(boxes.Answer(0, -1).error(), "its box has no button -1");
  EXPECT_FALSE(boxes.empty());
}

TEST(MessageBoxesTest, AnAnswerNamingNoBoxIsToTheOneThatShows) {
  MessageBoxes boxes;
  EXPECT_EQ(boxes.Answer(0, 0).error(), "it shows none");

  Answer answer;
  boxes.Ask(Box("Save?", 1), answer.GetCallback());
  EXPECT_TRUE(boxes.Answer(0, 0).has_value());
  EXPECT_TRUE(boxes.empty());
}

TEST(MessageBoxesTest, CloseCancelsOneBoxWhetherItShowsOrWaits) {
  MessageBoxes boxes;
  Answer first;
  Answer second;
  Answer third;
  const auto ask = [&boxes](int number, Answer& answer) {
    ElectronDeskMessageBox box = Box("Quit?", 3);
    box.box = number;
    boxes.Ask(std::move(box), answer.GetCallback());
  };
  ask(7, first);
  ask(8, second);
  ask(9, third);

  boxes.Close(8).Run();
  EXPECT_EQ(second.Take(), std::tuple(2, false));
  EXPECT_EQ(boxes.Shown(), R"({"id":1,"message":"Quit?"})");

  boxes.Close(7).Run();
  EXPECT_EQ(first.Take(), std::tuple(2, false));
  EXPECT_EQ(boxes.Shown(), R"({"id":3,"message":"Quit?"})");
  EXPECT_FALSE(third.IsReady());

  // Its answer raced the close.
  EXPECT_TRUE(boxes.Close(7).is_null());
}

TEST(MessageBoxesTest, CancelAnswersEveryBoxWithItsCancelButton) {
  MessageBoxes boxes;
  Answer first;
  Answer second;
  boxes.Ask(Box("Quit?", 3), first.GetCallback());
  boxes.Ask(Box("Save?", 2), second.GetCallback());

  boxes.Cancel();
  EXPECT_EQ(first.Take(), std::tuple(2, false));
  EXPECT_EQ(second.Take(), std::tuple(1, false));
  EXPECT_TRUE(boxes.empty());
}

}  // namespace
}  // namespace domicile
