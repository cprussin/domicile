// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_THROTTLE_H_
#define COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_THROTTLE_H_

#include "content/public/browser/navigation_throttle.h"

namespace content {
class NavigationThrottleRegistry;
}  // namespace content

namespace domicile {

// Cancels a <webview> guest's navigation to another local file, in its page or
// a frame, while an agent the user shared only some windows with was the last
// to press or key in it (WebViewGuest::agent_keeps_to_file). The shell's own
// navigations, such as an address the user typed, go on.
//
// Cancels and ignores, so the guest stays on its current page and commits no
// error page.
class AgentLocalFilesThrottle : public content::NavigationThrottle {
 public:
  // Adds a throttle to `registry`. The caller checks the navigation is in a
  // <webview> guest; see BrowserPageThrottle::MaybeCreateAndAdd.
  static void Add(content::NavigationThrottleRegistry& registry);

  explicit AgentLocalFilesThrottle(
      content::NavigationThrottleRegistry& registry);
  AgentLocalFilesThrottle(const AgentLocalFilesThrottle&) = delete;
  AgentLocalFilesThrottle& operator=(const AgentLocalFilesThrottle&) = delete;
  ~AgentLocalFilesThrottle() override;

  // content::NavigationThrottle:
  ThrottleCheckResult WillStartRequest() override;
  const char* GetNameForLogging() override;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_AGENT_LOCAL_FILES_THROTTLE_H_
