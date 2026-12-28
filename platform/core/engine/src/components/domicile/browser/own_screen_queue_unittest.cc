// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_queue.h"

#include <stdint.h>

#include <string>
#include <string_view>
#include <utility>

#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/test/bind.h"
#include "base/values.h"
#include "components/domicile/browser/own_screen_answer.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

OwnScreenQuestion Question(std::string_view ask, uint32_t id) {
  OwnScreenQuestion question;
  question.ask = ask;
  question.id = id;
  return question;
}

class OwnScreenQueueTest : public testing::Test {
 protected:
  void AskForCompositor(std::string_view ask, uint32_t id) {
    queue_.AskForCompositor(Question(ask, id), Hear("compositor"));
  }
  void AskForSite(uint32_t id) {
    queue_.AskForSite(Question(kAskForSite, id), Hear("site"));
  }
  void Answer(std::string_view ask, uint32_t id) {
    OwnScreenQueue::Tell tell = queue_.Answered(ask, id);
    if (tell) {
      std::move(tell).Run(base::DictValue());
    }
  }

  // What is up, as "askForSite 3", or nothing.
  std::string Up() const {
    const OwnScreenQuestion* next = queue_.Next();
    return next == nullptr
               ? std::string()
               : std::string(next->ask) + " " + std::to_string(next->id);
  }

  OwnScreenQueue queue_{/*locked=*/false};
  // Who heard an answer, in order.
  std::string told_;

 private:
  // Unretained: the queue goes before this does.
  OwnScreenQueue::Tell Hear(const std::string& who) {
    return base::BindOnce([](std::string* told, const std::string& who,
                             base::DictValue) { *told += who + ";"; },
                          base::Unretained(&told_), who);
  }
};

TEST_F(OwnScreenQueueTest, NothingIsUpUntilSomethingAsks) {
  EXPECT_EQ(Up(), "");
}

TEST_F(OwnScreenQueueTest, SitesAreAskedInTurn) {
  AskForSite(1);
  AskForSite(2);
  EXPECT_EQ(Up(), "askForSite 1");
  Answer(kAskForSite, 1);
  EXPECT_EQ(Up(), "askForSite 2");
  Answer(kAskForSite, 2);
  EXPECT_EQ(Up(), "");
  EXPECT_EQ(told_, "site;site;");
}

TEST_F(OwnScreenQueueTest, TheCompositorsQuestionGoesAheadOfASite) {
  AskForSite(1);
  AskForCompositor(kAskAboutShell, 1);
  EXPECT_EQ(Up(), "askAboutShell 1");
  Answer(kAskAboutShell, 1);
  EXPECT_EQ(Up(), "askForSite 1");
  EXPECT_EQ(told_, "compositor;");
}

TEST_F(OwnScreenQueueTest, TheCompositorsNewQuestionReplacesItsLast) {
  AskForCompositor(kAskAboutShell, 1);
  AskForCompositor(kAskForApp, 4);
  EXPECT_EQ(Up(), "askForApp 4");
  Answer(kAskAboutShell, 1);
  EXPECT_EQ(told_, "");
  Answer(kAskForApp, 4);
  EXPECT_EQ(Up(), "");
}

TEST_F(OwnScreenQueueTest, TheCompositorTakesBackOnlyItsOwnKind) {
  AskForCompositor(kAskForApp, 4);
  queue_.TakeBack(kAskAboutShell);
  EXPECT_EQ(Up(), "askForApp 4");
  queue_.TakeBack(kAskForApp);
  EXPECT_EQ(Up(), "");
}

TEST_F(OwnScreenQueueTest, ASiteThatStopsAskingIsNotAsked) {
  AskForSite(1);
  AskForSite(2);
  queue_.StopAskingForSite(1);
  EXPECT_EQ(Up(), "askForSite 2");
  Answer(kAskForSite, 1);
  EXPECT_EQ(told_, "");
}

TEST_F(OwnScreenQueueTest, ASiteThatAsksAgainAsItsQuestionIsDroppedIsAsked) {
  for (uint32_t id = 1; id <= 3; ++id) {
    // As WrapCallbackWithDefaultInvokeIfNotRun does: dropped, it still answers.
    queue_.AskForSite(
        Question(kAskForSite, id),
        base::BindOnce([](const base::ScopedClosureRunner&, base::DictValue) {},
                       base::ScopedClosureRunner(base::BindLambdaForTesting(
                           [this, id] { AskForSite(id + 10); }))));
  }
  queue_.StopAskingForSite(1);
  EXPECT_EQ(Up(), "askForSite 2");
  queue_.StopAskingForSite(2);
  queue_.StopAskingForSite(3);
  EXPECT_EQ(Up(), "askForSite 11");
  Answer(kAskForSite, 11);
  Answer(kAskForSite, 12);
  EXPECT_EQ(Up(), "askForSite 13");
}

TEST_F(OwnScreenQueueTest, ASitesQuestionCanChangeWhileItWaits) {
  AskForSite(1);
  AskForSite(2);
  queue_.ReviseForSite(2, base::DictValue().Set("devices", 1));
  EXPECT_EQ(queue_.Next()->page, base::DictValue());
  Answer(kAskForSite, 1);
  EXPECT_EQ(queue_.Next()->page, base::DictValue().Set("devices", 1));
  Answer(kAskForSite, 2);
  // The answer and the change crossed.
  queue_.ReviseForSite(2, base::DictValue());
  EXPECT_EQ(Up(), "");
}

TEST_F(OwnScreenQueueTest, ASiteWaitsForTheDeskToUnlock) {
  AskForSite(1);
  queue_.SetLocked(true);
  EXPECT_EQ(Up(), "");
  AskForSite(2);
  EXPECT_EQ(Up(), "");
  queue_.SetLocked(false);
  EXPECT_EQ(Up(), "askForSite 1");
}

}  // namespace
}  // namespace domicile
