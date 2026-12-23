// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_

#include <optional>

#include "components/domicile/common/written_lines.h"

namespace content {
class RenderFrameHost;
}  // namespace content

namespace domicile {

// The package of the shell whose page `frame` is in, as ShellSource had it
// when that page first asked, whatever is served since. A page the shell's
// page opened has its opener's. nullopt when the browser was told of none,
// which allows everything.
//
// Call it only for a frame of the shell's origin, on the UI thread.
std::optional<wire::ShellPackage> ShellPackageOf(
    content::RenderFrameHost& frame);

// Settles the package of every shell page there is, for ShellSource to change:
// a page that outlives its shell can't ask for the next shell's.
void PinShellPages();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_
