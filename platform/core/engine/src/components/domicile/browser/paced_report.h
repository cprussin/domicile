// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PACED_REPORT_H_
#define COMPONENTS_DOMICILE_BROWSER_PACED_REPORT_H_

#include "base/functional/callback.h"
#include "base/time/time.h"
#include "base/timer/timer.h"

namespace domicile {

// Reports a state at most every `kGap`. The first change reports at once.
// Changes within the gap make one more report when it ends, so the last state
// is always reported.
class PacedReport {
 public:
  static constexpr base::TimeDelta kGap = base::Milliseconds(50);

  // `report` reads the state when it runs. It may run until this is destroyed
  // or stopped.
  explicit PacedReport(base::RepeatingClosure report);
  PacedReport(const PacedReport&) = delete;
  PacedReport& operator=(const PacedReport&) = delete;
  ~PacedReport();

  // The state changed: reports at once, or when the gap ends.
  void Changed();

  // Reports at once whatever the gap, which starts again.
  void ReportNow();

  // Drops a report that waits.
  void Stop();

 private:
  void GapEnded();

  const base::RepeatingClosure report_;
  // Runs while a report is too recent for another.
  base::OneShotTimer gap_;
  // Whether the state changed since the last report.
  bool waiting_ = false;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PACED_REPORT_H_
