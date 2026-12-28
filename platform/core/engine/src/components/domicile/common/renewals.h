// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_COMMON_RENEWALS_H_
#define COMPONENTS_DOMICILE_COMMON_RENEWALS_H_

#include "base/callback_list.h"
#include "base/functional/callback_forward.h"

namespace domicile {

// What this process holds with a service it can outlive, such as the
// compositor or a D-Bus service. A service that restarts knows nothing it was
// told before, so each hold is made again with the next one.
//
// Whoever is connected to the service says when it comes and goes. Holds are
// made in the order they were added. Used on one sequence.
class Renewals {
 public:
  Renewals();
  Renewals(const Renewals&) = delete;
  Renewals& operator=(const Renewals&) = delete;
  ~Renewals();

  // Runs `renew` now if the service is up, and with each service that comes
  // up, until the result is destroyed. `renew` reads what to hold as it runs:
  // it may have changed since the last service. A hold added inside another's
  // `renew` runs twice for that service.
  [[nodiscard]] base::CallbackListSubscription Hold(
      base::RepeatingClosure renew);

  // Runs `lost` each time a service goes, until the result is destroyed.
  [[nodiscard]] base::CallbackListSubscription WhenLost(
      base::RepeatingClosure lost);

  // A service came up. It is a new one, even if none was seen to go.
  void ServiceUp();
  void ServiceGone();

 private:
  bool up_ = false;
  base::RepeatingClosureList renew_;
  base::RepeatingClosureList lost_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_COMMON_RENEWALS_H_
