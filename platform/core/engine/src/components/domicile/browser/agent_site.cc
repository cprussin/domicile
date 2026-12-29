// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_site.h"

namespace domicile {

bool IsOnAgentSite(const url::Origin& site, const GURL& url) {
  return site.IsSameOriginWith(url::Origin::Create(url));
}

bool LeavesAgentSite(const url::Origin& site,
                     const GURL& url,
                     NavigationStep step) {
  return step.main_frame && (step.renderer_initiated || step.redirect) &&
         !IsOnAgentSite(site, url);
}

}  // namespace domicile
