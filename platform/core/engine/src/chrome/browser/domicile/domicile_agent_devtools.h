// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_AGENT_DEVTOOLS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_AGENT_DEVTOOLS_H_

#include <optional>
#include <string>
#include <vector>

#include "base/types/expected.h"
#include "base/values.h"
#include "components/domicile/browser/command_protocol.h"
#include "ui/gfx/geometry/rect.h"
#include "url/origin.h"

namespace domicile {

// Carries out the command protocol's `devtools`: sends one DevTools Protocol
// method to browser window `window`'s page for an agent, agent seat `agent`
// when named, and answers with its result. With `site`, refuses it once the
// page is off that origin, and keeps the page there. With `only_shared`, for an
// agent the user shared only some windows with, a page that shows a local file
// runs no script of the agent's and goes to no other file. Refuses a window that is
// not open or is private, and a picture of the shell's page while it shows a
// private window. Attaches a client of its own for the one method and detaches
// once answered, so DevTools the user has open on the page keeps working.
void SendDevToolsToBrowserWindow(const std::string& window,
                                 const std::optional<std::string>& agent,
                                 const std::optional<url::Origin>& site,
                                 bool only_shared,
                                 const std::string& method,
                                 base::DictValue params,
                                 DevToolsAnswered answered);

// Why the shell's page is not pictured while `areas`, as FindShellPrivateAreas
// finds them, are private; nothing when none are.
std::optional<std::string> ShellShowsPrivate(
    const base::expected<std::vector<gfx::Rect>, std::string>& areas);

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_AGENT_DEVTOOLS_H_
