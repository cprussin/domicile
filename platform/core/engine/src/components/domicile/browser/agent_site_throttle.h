// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_THROTTLE_H_
#define COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_THROTTLE_H_

#include <optional>

#include "content/public/browser/navigation_throttle.h"
#include "url/origin.h"

namespace content {
class NavigationThrottleRegistry;
}  // namespace content

namespace domicile {

// Cancels a navigation that takes a <webview> guest off the site its agent is
// kept on (WebViewGuest::KeepAgentOn), before any request to the other site.
// Which ones: LeavesAgentSite. One that a kept page starts in another guest,
// such as a window it opened before, is held to the same site.
//
// Cancels and ignores, so the guest stays on its current page and commits no
// error page.
class AgentSiteThrottle : public content::NavigationThrottle {
 public:
  // Adds a throttle to `registry`. The caller checks the navigation is in a
  // <webview> guest; see BrowserPageThrottle::MaybeCreateAndAdd.
  static void Add(content::NavigationThrottleRegistry& registry);

  explicit AgentSiteThrottle(content::NavigationThrottleRegistry& registry);
  AgentSiteThrottle(const AgentSiteThrottle&) = delete;
  AgentSiteThrottle& operator=(const AgentSiteThrottle&) = delete;
  ~AgentSiteThrottle() override;

  // content::NavigationThrottle:
  ThrottleCheckResult WillStartRequest() override;
  ThrottleCheckResult WillRedirectRequest() override;
  const char* GetNameForLogging() override;

 private:
  ThrottleCheckResult Check(bool redirect);

  // The site the page that started this navigation is kept on, if it is.
  std::optional<url::Origin> initiator_site_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_AGENT_SITE_THROTTLE_H_
