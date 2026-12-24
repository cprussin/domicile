// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_COMMON_FOCUS_ASKS_H_
#define COMPONENTS_DOMICILE_COMMON_FOCUS_ASKS_H_

#include <algorithm>
#include <deque>

namespace domicile {

// The focus changes a page asked the compositor for and has not heard back
// about, so that an answer to an older one does not undo a newer one.
//
// The compositor reports a change of focus, not an answer to each ask: it says
// nothing where an ask changed nothing, and reports changes nobody asked for.
//
// Templated over the window id, as `ForwardedKeys` is. A null id is the page.
template <typename App>
class FocusAsks {
 public:
  // The page asked for `app` to have the keyboard.
  void Asked(const App& app) {
    if (asked_.empty() || asked_.back() != app) {
      asked_.push_back(app);
    }
  }

  // The compositor says `app` has the keyboard. False where that is an older
  // ask's answer and a newer one's is still to come. A change the page did not
  // ask for is the compositor's word on where the keyboard is, whatever was
  // asked before.
  bool Heard(const App& app) {
    const auto answered = std::ranges::find(asked_, app);
    if (answered == asked_.end()) {
      asked_.clear();
    } else {
      asked_.erase(asked_.begin(), std::next(answered));
    }
    return asked_.empty();
  }

 private:
  std::deque<App> asked_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_COMMON_FOCUS_ASKS_H_
