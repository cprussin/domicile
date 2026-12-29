// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_root_watch.h"

namespace domicile {

RootWatch::RootWatch(RootWatchOwner* owner) : owner_(owner) {}

RootWatch::~RootWatch() = default;

void RootWatch::Start(aura::Window* root, aura::Window* own) {
  root_ = root;
  own_ = own;
  for (aura::Window* other : root->children()) {
    watched_.AddObservation(other);
  }
  watched_.AddObservation(root);
}

void RootWatch::Stop() {
  watched_.RemoveAllObservations();
  own_ = nullptr;
  root_ = nullptr;
}

void RootWatch::OnWindowAdded(aura::Window* window) {
  // Not a window put in one of the others: it can go with that one, unseen
  // from here.
  if (window->parent() == root_ && window != own_) {
    watched_.AddObservation(window);
    owner_->Raise();
  }
}

void RootWatch::OnWillRemoveWindow(aura::Window* window) {
  if (watched_.IsObservingSource(window)) {
    watched_.RemoveObservation(window);
  }
}

void RootWatch::OnWindowStackingChanged(aura::Window*) {
  owner_->Raise();
}

void RootWatch::OnWindowBoundsChanged(aura::Window* window,
                                      const gfx::Rect&,
                                      const gfx::Rect&,
                                      ui::PropertyChangeReason) {
  if (window == root_) {
    owner_->Fit();
  }
}

void RootWatch::OnWindowDestroying(aura::Window* window) {
  if (window == root_) {
    owner_->RootClosing();
  }
}

}  // namespace domicile
