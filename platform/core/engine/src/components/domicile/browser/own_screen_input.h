// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_INPUT_H_
#define COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_INPUT_H_

#include <set>

#include "base/time/time.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/pointer_details.h"

namespace ui {
class Event;
}  // namespace ui

namespace domicile {

// Which of the user's input goes on while Domicile's own screen is up.
//
// The screen asks what a shell may do, so the shell must not see what the user
// does there, nor get an answer out of a click or key meant for something
// else:
//
// - Nothing reaches anything but the screen.
// - Presses that come before the user could have read the question are
//   dropped: a shell can ask in the middle of a double click it told the user
//   to make. So is all that follows from such a press, or from one made before
//   the screen came up: its release, its drag, and the repeats of a held Enter.
class OwnScreenInput {
 public:
  // How long the screen is up before it takes a press. Longer than a double
  // click.
  static constexpr base::TimeDelta kUnread = base::Milliseconds(700);

  OwnScreenInput();
  OwnScreenInput(const OwnScreenInput&) = delete;
  OwnScreenInput& operator=(const OwnScreenInput&) = delete;
  ~OwnScreenInput();

  // The user can see the question from `now`. No press passes before this.
  void Drawn(base::TimeTicks now);

  // Whether `event` goes on to its target, which is in the screen if
  // `at_screen`.
  bool Passes(const ui::Event& event, bool at_screen, base::TimeTicks now);

 private:
  base::TimeTicks drawn_;
  // What was pressed on the screen and is still down.
  std::set<ui::DomCode> keys_;
  std::set<int> buttons_;
  std::set<ui::PointerId> touches_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_INPUT_H_
