// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_H_
#define COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_H_

class GURL;

namespace domicile {

// Whether a page or frame at `from` that goes to `to` shows a local file it
// did not show. An agent the user shared only some windows with takes no page
// there: the user shared the file, not the files it links to. See
// AgentLocalFilesThrottle.
bool LeadsToAnotherFile(const GURL& from, const GURL& to);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_H_
