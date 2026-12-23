// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_H_

namespace aura {
class Window;
}  // namespace aura

namespace domicile {

// Domicile's own screen: where it asks what a shell may do, and what an
// application wants that no shell may answer, above the shell and every window. The shell cannot cover it, answer it, or see what is done there.
// See docs/architecture/OWN-SCREEN.md.
//
// Hears questions from the compositor (`ask_about_shell` and
// `ask_for_app` on the control channel). Must be called on the UI thread, before a shell can bind a channel.
void StartOwnScreen();

// The window that takes all of the user's input while the screen is up, or null
// while it is not. UI thread only.
aura::Window* OwnScreenWindow();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_OWN_SCREEN_H_
