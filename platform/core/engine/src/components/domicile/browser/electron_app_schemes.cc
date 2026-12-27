// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_app_schemes.h"

#include <algorithm>
#include <vector>

#include "base/no_destructor.h"
#include "base/synchronization/lock.h"
#include "base/thread_annotations.h"

namespace domicile {

namespace {

struct Registered {
  base::Lock lock;
  std::vector<ElectronScheme> schemes GUARDED_BY(lock);
};

Registered& TheRegistered() {
  static base::NoDestructor<Registered> registered;
  return *registered;
}

}  // namespace

std::vector<ElectronScheme> ElectronAppSchemes() {
  Registered& registered = TheRegistered();
  base::AutoLock lock(registered.lock);
  return registered.schemes;
}

void AddElectronAppSchemes(const std::vector<ElectronScheme>& schemes) {
  Registered& registered = TheRegistered();
  base::AutoLock lock(registered.lock);
  for (const ElectronScheme& scheme : schemes) {
    auto found = std::ranges::find(registered.schemes, scheme.scheme,
                                   &ElectronScheme::scheme);
    if (found == registered.schemes.end()) {
      registered.schemes.push_back(scheme);
    } else {
      found->standard |= scheme.standard;
      found->secure |= scheme.secure;
      found->bypass_csp |= scheme.bypass_csp;
      found->cors_enabled |= scheme.cors_enabled;
      found->supports_fetch |= scheme.supports_fetch;
      found->allows_service_workers |= scheme.allows_service_workers;
    }
  }
  AddElectronSchemes(registered.schemes);
}

}  // namespace domicile
