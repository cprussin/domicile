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
// restarts too: the Bus says that the service is gone (patch 0472), joins the
// next one and says who has the name there (patch 0410).
//
// It hears of changes only. A service that already has the name is not
// reported, so a caller asks for its first hold itself.
//
// The last service may still run as `lost` does: another can take the name from
// it, as a second desk does. So an answer that arrives later is not always the
// next service's. Its sender, a unique name, says whose it is.
class BusServiceRenewals {
 public:
  BusServiceRenewals(scoped_refptr<dbus::Bus> bus, std::string name);
  BusServiceRenewals(const BusServiceRenewals&) = delete;
  BusServiceRenewals& operator=(const BusServiceRenewals&) = delete;
  ~BusServiceRenewals();

  Renewals& renewals() { return renewals_; }

  // Whether nothing has the name. As `lost` runs, false means that another
  // service took it from the last, which may still run.
  bool gone() const { return gone_; }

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
