// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_BUS_SERVICE_RENEWALS_H_
#define COMPONENTS_DOMICILE_BROWSER_BUS_SERVICE_RENEWALS_H_

#include <string>

#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/common/renewals.h"
#include "dbus/bus.h"

namespace domicile {

// `Renewals` with whichever service has `name` on `bus`. It covers a bus that
// restarts too: the Bus joins the next one and says who has the name there
// (patch 0410).
//
// It hears of changes only. A service that already has the name is not
// reported, so a caller asks for its first hold itself.
//
// An answer from the last service always arrives before `lost` runs, as the
// bus delivers in order. One that arrives later is the next service's.
class BusServiceRenewals {
 public:
  BusServiceRenewals(scoped_refptr<dbus::Bus> bus, std::string name);
  BusServiceRenewals(const BusServiceRenewals&) = delete;
  BusServiceRenewals& operator=(const BusServiceRenewals&) = delete;
  ~BusServiceRenewals();

  Renewals& renewals() { return renewals_; }

 private:
  // `owner` is empty when the name has none.
  void OnOwner(const std::string& owner);

  const scoped_refptr<dbus::Bus> bus_;
  const std::string name_;
  bool gone_ = false;
  Renewals renewals_;
  // Kept to stop listening with.
  dbus::Bus::ServiceOwnerChangeCallback on_owner_;
  base::WeakPtrFactory<BusServiceRenewals> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_BUS_SERVICE_RENEWALS_H_
