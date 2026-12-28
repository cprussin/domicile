// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/picker_turns.h"

#include <memory>
#include <string>
#include <vector>

#include "base/functional/bind.h"
#include "base/test/task_environment.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using testing::ElementsAre;

class PickerTurnsTest : public testing::Test {
 protected:
  std::unique_ptr<PickerTurns::Turn> Wait(const std::string& page) {
    return turns_.Wait(base::BindOnce(
        [](std::vector<std::string>* opened, const std::string& page) {
          opened->push_back(page);
        },
        base::Unretained(&opened_), page));
  }

  void Settle() { task_environment_.RunUntilIdle(); }

  base::test::SingleThreadTaskEnvironment task_environment_;
  PickerTurns turns_;
  std::vector<std::string> opened_;
};

TEST_F(PickerTurnsTest, APickerOpensOnceTheOneBeforeItCloses) {
  std::unique_ptr<PickerTurns::Turn> first = Wait("first");
  std::unique_ptr<PickerTurns::Turn> second = Wait("second");
  Settle();
  EXPECT_THAT(opened_, ElementsAre("first"));

  first.reset();
  Settle();
  EXPECT_THAT(opened_, ElementsAre("first", "second"));
}

TEST_F(PickerTurnsTest, APageThatLeavesWhileItWaitsOpensNothing) {
  std::unique_ptr<PickerTurns::Turn> first = Wait("first");
  std::unique_ptr<PickerTurns::Turn> second = Wait("second");
  std::unique_ptr<PickerTurns::Turn> third = Wait("third");
  Settle();

  second.reset();
  Settle();
  EXPECT_THAT(opened_, ElementsAre("first"));

  first.reset();
  Settle();
  EXPECT_THAT(opened_, ElementsAre("first", "third"));
}

// A guest that closes ends its picker and those it has waiting together.
TEST_F(PickerTurnsTest, TurnsThatGoTogetherOpenNothing) {
  std::unique_ptr<PickerTurns::Turn> first = Wait("first");
  std::unique_ptr<PickerTurns::Turn> second = Wait("second");
  Settle();

  first.reset();
  second.reset();
  Settle();
  EXPECT_THAT(opened_, ElementsAre("first"));
}

}  // namespace
}  // namespace domicile
