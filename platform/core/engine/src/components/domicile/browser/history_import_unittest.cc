// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/history_import.h"

#include <memory>
#include <string>
#include <utility>
#include <vector>

#include "base/files/scoped_temp_dir.h"
#include "base/functional/bind.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/cancelable_task_tracker.h"
#include "base/test/task_environment.h"
#include "base/test/test_future.h"
#include "base/time/time.h"
#include "base/types/expected.h"
#include "components/history/core/browser/history_service.h"
#include "components/history/core/browser/history_types.h"
#include "components/history/core/test/history_service_test_util.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"

namespace domicile {
namespace {

class HistoryImportTest : public testing::Test {
 protected:
  void SetUp() override {
    ASSERT_TRUE(directory_.CreateUniqueTempDir());
    service_ = history::CreateHistoryService(directory_.GetPath(),
                                             /*create_db=*/true);
    ASSERT_TRUE(service_);
  }

  // How many of `visits` the history added.
  int Import(std::vector<ImportedVisit> visits) {
    base::test::TestFuture<base::expected<int, std::string>> added;
    AddImportedVisits(*service_, std::move(visits), added.GetCallback(),
                      tracker_);
    return added.Get().value();
  }

  void RemoveImported() {
    base::test::TestFuture<base::expected<void, std::string>> done;
    DeleteImportedVisits(*service_, done.GetCallback(), tracker_);
    ASSERT_TRUE(done.Get().has_value());
  }

  // `url`'s row and visits.
  history::QueryURLAndVisitsResult Page(const std::string& url) {
    base::test::TestFuture<history::QueryURLAndVisitsResult> found;
    service_->QueryURLAndVisits(GURL(url),
                                history::VisitQuery404sPolicy::kInclude404s,
                                found.GetCallback(), &tracker_);
    return found.Take();
  }

  // A visit made in this browser.
  void Visit(const std::string& url, base::Time time) {
    service_->AddPage(GURL(url), time, history::SOURCE_BROWSED);
  }

  base::test::TaskEnvironment environment_;
  base::ScopedTempDir directory_;
  base::CancelableTaskTracker tracker_;
  std::unique_ptr<history::HistoryService> service_;
};

TEST_F(HistoryImportTest, AddsEachVisitOnce) {
  const base::Time time = base::Time::Now() - base::Days(1);
  const ImportedVisit visit = {.url = GURL("https://a.example/"),
                               .title = "A",
                               .time = time,
                               .typed = true};
  ImportedVisit later = visit;
  later.time = time + base::Microseconds(1);

  EXPECT_EQ(Import({visit, visit, later}), 2);
  EXPECT_EQ(Import({visit, later}), 0);

  const history::QueryURLAndVisitsResult page = Page("https://a.example/");
  EXPECT_EQ(page.visits.size(), 2u);
  EXPECT_EQ(page.row.title(), u"A");
  EXPECT_EQ(page.row.typed_count(), 2);
}

TEST_F(HistoryImportTest, LeavesOutWhatTheHistoryNoLongerKeeps) {
  EXPECT_EQ(Import({{.url = GURL("https://old.example/"),
                     .title = "Old",
                     .time = base::Time::Now() - base::Days(91),
                     .typed = false}}),
            0);
  EXPECT_FALSE(Page("https://old.example/").success);
}

TEST_F(HistoryImportTest, KeepsTheTitleThisBrowserSaw) {
  const base::Time time = base::Time::Now() - base::Hours(1);
  Visit("https://a.example/", time);
  service_->SetPageTitle(GURL("https://a.example/"), u"New");

  EXPECT_EQ(Import({{.url = GURL("https://a.example/"),
                     .title = "Old",
                     .time = time - base::Days(1),
                     .typed = false}}),
            1);
  EXPECT_EQ(Page("https://a.example/").row.title(), u"New");
}

TEST_F(HistoryImportTest, RemovesOnlyWhatWasImported) {
  const base::Time now = base::Time::Now();
  Visit("https://a.example/", now - base::Hours(1));
  std::vector<ImportedVisit> visits;
  for (const base::TimeDelta ago :
       {base::Days(89), base::Days(30), base::Hours(2), base::TimeDelta()}) {
    for (const char* url : {"https://a.example/", "https://b.example/"}) {
      visits.push_back(
          {.url = GURL(url), .title = "", .time = now - ago, .typed = false});
    }
  }
  EXPECT_EQ(Import(visits), 8);

  RemoveImported();

  const history::QueryURLAndVisitsResult kept = Page("https://a.example/");
  ASSERT_EQ(kept.visits.size(), 1u);
  EXPECT_EQ(kept.visits.front().visit_time, now - base::Hours(1));
  EXPECT_FALSE(Page("https://b.example/").success);
  // What was removed can be imported again.
  EXPECT_EQ(Import(visits), 8);
}

}  // namespace
}  // namespace domicile
