// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_

#include <optional>

#include "base/functional/callback.h"
#include "components/domicile/common/written_lines.h"
#include "content/public/browser/frame_tree_node_id.h"

namespace content {
class RenderFrameHost;
}  // namespace content

namespace domicile {

// The package of the shell whose page `frame` is in, as ShellSource had it
// when that page first asked, whatever is served since. A window the shell's
// page opened is a package that lists nothing. nullopt when the browser was told of none,
// which allows everything.
//
// Call it only for a frame of the shell's origin, on the UI thread.
std::optional<wire::ShellPackage> ShellPackageOf(
    content::RenderFrameHost& frame);

// Whether the shell whose page `frame` is in may do what `permission` allows,
// asked at each use. Logs a refusal, naming the permission. As ShellPackageOf,
// only for a frame of the shell's origin, on the UI thread.
bool ShellMay(content::RenderFrameHost& frame, wire::Permission permission);

// ShellMay for the document in `frame`, for as long as it is there. False
// after.
base::RepeatingCallback<bool(wire::Permission)> WhatTheShellMayDo(
    content::RenderFrameHost& frame);

// ShellMay for what a shell page is told without asking, such as the
// downloads. A shell that lists no such permission may never want it, so this
// is no error.
bool ShellIsTold(content::RenderFrameHost& frame, wire::Permission permission);

// Whether a page may read the user's files at domicile://home/, for
// ShellURLLoaderFactory: the frame its loads come from, or the one that
// navigates. A worker has no frame, and may not.
base::RepeatingCallback<bool()> MayPageReadFiles(int process_id, int frame_id);
base::RepeatingCallback<bool()> MayNavigationReadFiles(
    content::FrameTreeNodeId frame);

// Settles the package of the shell's page, for ShellSource to change: a page
// that outlives its shell can't ask for the next shell's.
void PinShellPage();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_SHELL_PACKAGE_H_
