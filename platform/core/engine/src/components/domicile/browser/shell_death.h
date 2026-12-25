// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_DEATH_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_DEATH_H_

#include <string>

#include "base/process/kill.h"
#include "url/gurl.h"

namespace domicile {

// Whether `page` is the shell's own page: any path on domicile://shell.
bool IsTheShellsPage(const GURL& page);

// The line the engine dies with when the shell at `page` loses its renderer:
// that this is a bug in Domicile, and why the renderer went.
std::string ShellDeathMessage(const GURL& page,
                              base::TerminationStatus status,
                              int exit_code);

// Ends the engine with ShellDeathMessage if `page` is the shell's. The
// shell's renderer goes only through a bug in Domicile, so the engine fails
// loudly rather than cover for it; the binary's supervisor starts a new one.
// Any other page returns, to Chrome's sad tab or the <webview>'s report.
// SadTabHelper calls it (patch 0124).
void DieIfTheShellDied(const GURL& page,
                       base::TerminationStatus status,
                       int exit_code);

// Ends the engine if `page` is the shell's, whose renderer died before the page
// committed. DieIfTheShellDied never hears of that one: with nothing committed,
// the window has no page to name. SadTabHelper calls it (patch 0124).
void DieIfTheShellDiedLoading(const GURL& page);

// From now on both return for the shell's page too. Called as the
// engine starts to exit: a session's end signals the renderers as well, so the
// shell's may go first, and the engine still has to end cleanly.
void ExpectTheShellToDie();

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_DEATH_H_
