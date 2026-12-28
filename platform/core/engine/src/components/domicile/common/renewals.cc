// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/renewals.h"

#include <utility>

#include "base/functional/callback.h"

namespace domicile {

Renewals::Renewals() = default;
Renewals::~Renewals() = default;

base::CallbackListSubscription Renewals::Hold(base::RepeatingClosure renew) {
  if (up_) {
    renew.Run();
  }
  return renew_.Add(std::move(renew));
}

base::CallbackListSubscription Renewals::WhenLost(base::RepeatingClosure lost) {
  return lost_.Add(std::move(lost));
}

void Renewals::ServiceUp() {
  up_ = true;
  renew_.Notify();
}

void Renewals::ServiceGone() {
  up_ = false;
  lost_.Notify();
}

}  // namespace domicile
