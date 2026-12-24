// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/history_import.h"

#include <algorithm>
#include <memory>
#include <optional>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/functional/callback.h"
#include "base/location.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/cancelable_task_tracker.h"
#include "base/time/time.h"
#include "base/types/expected.h"
#include "components/history/core/browser/history_backend.h"
#include "components/history/core/browser/history_database.h"
#include "components/history/core/browser/history_db_task.h"
#include "components/history/core/browser/history_service.h"
#include "components/history/core/browser/history_types.h"
#include "components/history/core/browser/url_row.h"
#include "ui/base/page_transition_types.h"

namespace domicile {
namespace {

// Marks a visit `AddImportedVisits` added, in the history database. Chromium
// gives it only to what it copies from another computer's Windows backup.
constexpr history::VisitSource kImported =
    history::SOURCE_OS_MIGRATION_IMPORTED;

// How long Chromium keeps a visit.
constexpr base::TimeDelta kKept =
    base::Days(history::HistoryBackend::kExpireDaysThreshold);

// Adds visits to the history on its own sequence.
class ImportingVisits : public history::HistoryDBTask {
 public:
  ImportingVisits(std::vector<ImportedVisit> visits, VisitsImported imported)
      : visits_(std::move(visits)), imported_(std::move(imported)) {}

  ImportingVisits(const ImportingVisits&) = delete;
  ImportingVisits& operator=(const ImportingVisits&) = delete;

  ~ImportingVisits() override = default;

  bool RunOnDBThread(history::HistoryBackend* backend,
                     history::HistoryDatabase* db) override {
    for (const ImportedVisit& visit : visits_) {
      if (backend->IsExpiredVisitTime(visit.time)) {
        continue;
      }
      history::URLRow page;
      const history::URLID page_id = db->GetRowForURL(visit.url, &page);
      if (page_id != 0 && HasVisit(*db, page_id, visit.time)) {
        continue;
      }
      history::HistoryAddPageArgs args;
      args.url = visit.url;
      args.time = visit.time;
      args.transition = visit.typed ? ui::PAGE_TRANSITION_TYPED
                                    : ui::PAGE_TRANSITION_LINK;
      args.visit_source = kImported;
      args.consider_for_ntp_most_visited = false;
      // The title this browser saw is as new or newer.
      if (page.title().empty() && !visit.title.empty()) {
        args.title = base::UTF8ToUTF16(visit.title);
      }
      backend->AddPage(args);
      ++added_;
    }
    return true;
  }

  void DoneRunOnMainThread() override {
    std::move(imported_).Run(base::ok(added_));
  }

 private:
  static bool HasVisit(history::HistoryDatabase& db,
                       history::URLID page,
                       base::Time time) {
    history::VisitVector visits;
    db.GetVisitsForTimes(base::span_from_ref(time), &visits);
    return std::ranges::contains(visits, page, &history::VisitRow::url_id);
  }

  const std::vector<ImportedVisit> visits_;
  int added_ = 0;
  VisitsImported imported_;
};

// Removes imported visits from the history on its own sequence, a day of them
// at a time so other history work is not held up.
class RemovingImportedVisits : public history::HistoryDBTask {
 public:
  explicit RemovingImportedVisits(CommandDone done) : done_(std::move(done)) {}

  RemovingImportedVisits(const RemovingImportedVisits&) = delete;
  RemovingImportedVisits& operator=(const RemovingImportedVisits&) = delete;

  ~RemovingImportedVisits() override = default;

  bool RunOnDBThread(history::HistoryBackend* backend,
                     history::HistoryDatabase* db) override {
    const bool last = end_ > base::Time::Now();
    history::VisitVector visits;
    // A null time is unbounded.
    db->GetAllVisitsInRange(begin_, last ? base::Time() : end_,
                            /*app_id=*/std::nullopt, /*max_results=*/0,
                            &visits);
    history::VisitSourceMap sources;
    db->GetVisitsSource(visits, &sources);
    // A visit with no source was made in this browser.
    std::erase_if(visits, [&sources](const history::VisitRow& visit) {
      const auto source = sources.find(visit.visit_id);
      return source == sources.end() || source->second != kImported;
    });
    backend->RemoveVisits(visits, history::DeletionInfo::Reason::kOther);
    begin_ = end_;
    end_ += base::Days(1);
    return last;
  }

  void DoneRunOnMainThread() override { std::move(done_).Run(base::ok()); }

 private:
  // The visits the next run looks at: at first, any left from before Chromium
  // last removed old ones.
  base::Time begin_;
  base::Time end_ = base::Time::Now() - kKept;
  CommandDone done_;
};

}  // namespace

void AddImportedVisits(history::HistoryService& service,
                       std::vector<ImportedVisit> visits,
                       VisitsImported imported,
                       base::CancelableTaskTracker& tracker) {
  service.ScheduleDBTask(FROM_HERE,
                         std::make_unique<ImportingVisits>(
                             std::move(visits), std::move(imported)),
                         &tracker);
}

void DeleteImportedVisits(history::HistoryService& service,
                          CommandDone done,
                          base::CancelableTaskTracker& tracker) {
  service.ScheduleDBTask(
      FROM_HERE, std::make_unique<RemovingImportedVisits>(std::move(done)),
      &tracker);
}

}  // namespace domicile
