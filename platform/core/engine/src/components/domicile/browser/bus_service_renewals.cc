// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/bus_service_renewals.h"

#include <utility>

#include "base/functional/bind.h"

namespace domicile {

BusServiceRenewals::BusServiceRenewals(scoped_refptr<dbus::Bus> bus,
                                       std::string name)
    : bus_(std::move(bus)), name_(std::move(name)) {
  on_owner_ = base::BindRepeating(&BusServiceRenewals::OnOwner,
                                  weak_factory_.GetWeakPtr());
  bus_->ListenForServiceOwnerChange(name_, on_owner_);
}

BusServiceRenewals::~BusServiceRenewals() {
  bus_->UnlistenForServiceOwnerChange(name_, on_owner_);
}

void BusServiceRenewals::OnOwner(const std::string& owner) {
  const bool was_gone = std::exchange(gone_, owner.empty());
  if (!was_gone) {
    renewals_.ServiceGone();
  }
  if (!gone_) {
    renewals_.ServiceUp();
  }
}

}  // namespace domicile
