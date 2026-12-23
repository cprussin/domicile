// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_

#include "components/domicile/browser/command_protocol.h"

namespace aura {
class Window;
}  // namespace aura

namespace gfx {
class Point;
}  // namespace gfx

namespace domicile {

// The card over a shell the user is trying, with a button to keep it and one to
// go back. It is a window above the shell's, so the shell cannot cover it or
// press it. The desk around it stays the shell's, keyboard included.
// See docs/architecture/TRYING-A-SHELL.md.
//
// All on the UI thread.

// Shows the card, in place of any that is up. It goes to each shell that loads
// under it, and hides while the desk is locked. `gone` runs once it is gone:
// with what the user picked, `kHidden`, or why it cannot be shown.
void ShowTrialCard(const TrialCard& card, TrialCardGone gone);

// Takes the card down, if one is up.
void HideTrialCard();

// Whether the card is at `point` of `root`.
bool TrialCardCovers(const aura::Window& root, const gfx::Point& point);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_
