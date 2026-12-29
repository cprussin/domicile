// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_H_
#define COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_H_

#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {

// Where a top-level navigation stands when it is asked about.
struct NavigationStep {
  bool main_frame = false;
  // Started by the page: a link, a form or a script.
  bool renderer_initiated = false;
  // A redirect of it, rather than its start.
  bool redirect = false;
};

// Whether `url` is on `site`. `about:blank`, `data:` and other addresses with
// no origin are on none.
bool IsOnAgentSite(const url::Origin& site, const GURL& url);

// Whether a navigation to `url` takes a page off `site`, where an agent the
// user let reach only some windows drives it.
//
// - Its start counts only when the page made it. `Page.navigate` and the
//   shell's own are browser-initiated: `devtools` checks the first
//   (SendDevToolsToBrowserWindow), and the second is the user's.
// - Every redirect counts: a page's own address can send it anywhere.
// - A page's own `about:blank` counts too, but makes no request, so no throttle
//   is asked. It has the page's origin and can't show another site.
bool LeavesAgentSite(const url::Origin& site,
                     const GURL& url,
                     NavigationStep step);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_H_
