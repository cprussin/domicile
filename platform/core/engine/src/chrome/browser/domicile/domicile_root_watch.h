// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_ROOT_WATCH_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_ROOT_WATCH_H_

#include "base/memory/raw_ptr.h"
#include "base/scoped_multi_source_observation.h"
#include "ui/aura/window.h"
#include "ui/aura/window_observer.h"

namespace domicile {

// Has a window of Domicile's own in the host's root window.
class RootWatchOwner {
 public:
  // Another window came, or the order changed: put its own where it goes.
  virtual void Raise() = 0;
  // The root window has another size.
  virtual void Fit() = 0;
  // The root window is closing. Its own window must leave it.
  virtual void RootClosing() = 0;

 protected:
  virtual ~RootWatchOwner() = default;
};

// Watches the host's root window and its children, so nothing goes over a
// window of Domicile's own unseen.
class RootWatch : public aura::WindowObserver {
 public:
  explicit RootWatch(RootWatchOwner* owner);

  RootWatch(const RootWatch&) = delete;
  RootWatch& operator=(const RootWatch&) = delete;

  ~RootWatch() override;

  // Call before `own`, the owner's window, goes in `root`.
  void Start(aura::Window* root, aura::Window* own);
  void Stop();

  // aura::WindowObserver:
  void OnWindowAdded(aura::Window* window) override;
  void OnWillRemoveWindow(aura::Window* window) override;
  void OnWindowStackingChanged(aura::Window* window) override;
  void OnWindowBoundsChanged(aura::Window* window,
                             const gfx::Rect& old_bounds,
                             const gfx::Rect& new_bounds,
                             ui::PropertyChangeReason reason) override;
  void OnWindowDestroying(aura::Window* window) override;

 private:
  const raw_ptr<RootWatchOwner> owner_;
  raw_ptr<aura::Window> root_ = nullptr;
  raw_ptr<aura::Window> own_ = nullptr;
  base::ScopedMultiSourceObservation<aura::Window, aura::WindowObserver>
      watched_{this};
};

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_ROOT_WATCH_H_
