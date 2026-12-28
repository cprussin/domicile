// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_

#include <stdint.h>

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
// press it. The desk around it stays the shell's, keyboard included, except
// while the user types what to change.
// See docs/architecture/TRYING-A-SHELL.md.
//
// All on the UI thread.

// Shows the card, in place of any older one that is up. It goes to each shell
// that loads under it, and hides while the desk is locked. `answered` runs once
// the user picks something, with `kHidden` once it is gone, or with why it
// cannot be shown. After a pick that `TrialCardStays`, the card stays up and
// takes no other until the next call.
void ShowTrialCard(const TrialCard& card, TrialCardAnswered answered);

// Takes down any card older than `revision`.
void HideTrialCard(uint32_t revision);

// Whether the card is at `point` of `root`.
bool TrialCardCovers(const aura::Window& root, const gfx::Point& point);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_TRIAL_CARD_H_
