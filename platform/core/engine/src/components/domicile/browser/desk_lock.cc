// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_lock.h"

#include <atomic>
#include <utility>

#include "base/check.h"
#include "base/functional/callback.h"
#include "base/no_destructor.h"
#include "base/synchronization/lock.h"
#include "base/thread_annotations.h"

namespace domicile {

namespace {

std::atomic<bool> g_locked{false};

// What `OnChange` keeps. Read on the channel's thread and set on another.
struct Change {
  base::Lock lock;
  base::RepeatingClosure run GUARDED_BY(lock);
};

Change& OnChangeSlot() {
  static base::NoDestructor<Change> change;
  return *change;
}

}  // namespace

// static
bool DeskLock::IsLocked() {
  return g_locked.load(std::memory_order_acquire);
}

// static
void DeskLock::Set(bool locked) {
  if (g_locked.exchange(locked, std::memory_order_acq_rel) == locked) {
    return;
  }
  base::RepeatingClosure changed;
  {
    Change& slot = OnChangeSlot();
    base::AutoLock hold(slot.lock);
    changed = slot.run;
  }
  if (!changed.is_null()) {
    changed.Run();
  }
}

// static
void DeskLock::OnChange(base::RepeatingClosure changed) {
  Change& slot = OnChangeSlot();
  base::AutoLock hold(slot.lock);
  CHECK(slot.run.is_null() || changed.is_null());
  slot.run = std::move(changed);
}

}  // namespace domicile
