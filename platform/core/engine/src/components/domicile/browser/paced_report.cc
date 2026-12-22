// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/paced_report.h"

#include <utility>

#include "base/functional/bind.h"
#include "base/location.h"

namespace domicile {

PacedReport::PacedReport(base::RepeatingClosure report)
    : report_(std::move(report)) {}

PacedReport::~PacedReport() = default;

void PacedReport::Changed() {
  if (gap_.IsRunning()) {
    waiting_ = true;
  } else {
    ReportNow();
  }
}

void PacedReport::ReportNow() {
  waiting_ = false;
  // Unretained: the timer is a member, so it never runs after this is gone.
  // Started first, so a change `report_` makes waits.
  gap_.Start(FROM_HERE, kGap,
             base::BindOnce(&PacedReport::GapEnded, base::Unretained(this)));
  report_.Run();
}

void PacedReport::Stop() {
  waiting_ = false;
  gap_.Stop();
}

void PacedReport::GapEnded() {
  if (waiting_) {
    ReportNow();
  }
}

}  // namespace domicile
