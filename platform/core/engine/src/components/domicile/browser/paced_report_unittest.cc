// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/paced_report.h"

#include <vector>

#include "base/functional/bind.h"
#include "base/test/task_environment.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using testing::ElementsAre;

class PacedReportTest : public testing::Test {
 protected:
  void Set(int state) {
    state_ = state;
    report_.Changed();
  }

  base::test::TaskEnvironment tasks_{
      base::test::TaskEnvironment::TimeSource::MOCK_TIME};
  int state_ = 0;
  std::vector<int> reported_;
  PacedReport report_{base::BindRepeating(
      [](PacedReportTest* test) { test->reported_.push_back(test->state_); },
      base::Unretained(this))};
};

TEST_F(PacedReportTest, AChangeAloneIsReportedAtOnce) {
  Set(1);
  EXPECT_THAT(reported_, ElementsAre(1));

  tasks_.FastForwardBy(PacedReport::kGap);
  EXPECT_THAT(reported_, ElementsAre(1));
  Set(2);
  EXPECT_THAT(reported_, ElementsAre(1, 2));
}

TEST_F(PacedReportTest, ChangesInTheGapMakeOneReportOfTheLast) {
  for (int state = 1; state <= 1000; ++state) {
    Set(state);
  }
  EXPECT_THAT(reported_, ElementsAre(1));

  tasks_.FastForwardBy(PacedReport::kGap);
  EXPECT_THAT(reported_, ElementsAre(1, 1000));
  // That report starts a gap too.
  Set(1001);
  EXPECT_THAT(reported_, ElementsAre(1, 1000));
  tasks_.FastForwardBy(PacedReport::kGap);
  EXPECT_THAT(reported_, ElementsAre(1, 1000, 1001));
}

TEST_F(PacedReportTest, AReportNowCoversTheOneThatWaits) {
  Set(1);
  Set(2);
  report_.ReportNow();
  EXPECT_THAT(reported_, ElementsAre(1, 2));

  tasks_.FastForwardBy(2 * PacedReport::kGap);
  EXPECT_THAT(reported_, ElementsAre(1, 2));
}

TEST_F(PacedReportTest, AStoppedReportDropsTheOneThatWaits) {
  Set(1);
  Set(2);
  report_.Stop();

  tasks_.FastForwardBy(2 * PacedReport::kGap);
  EXPECT_THAT(reported_, ElementsAre(1));
}

}  // namespace
}  // namespace domicile
