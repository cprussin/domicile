// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_NAVIGATION_THROTTLE_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_NAVIGATION_THROTTLE_H_

#include "content/public/browser/navigation_throttle.h"

namespace content {
class NavigationThrottleRegistry;
}  // namespace content

namespace domicile {

// Keeps the shell's window on the shell. A page that navigates away takes the
// desktop with it, and an address can carry data out. Sites belong in a
// <webview>.
//
// Covers any navigation of a main frame that the shell's page starts or that
// would replace it: `location`, a link, a form, a frame's `_top` link and a
// window the page opens. A reload and `load_shell` stay on the shell, so they
// load.
//
// Cancels rather than blocks: blocking commits an error page over the shell.
class ShellNavigationThrottle : public content::NavigationThrottle {
 public:
  // Adds a throttle to `registry` if the navigation takes the shell's window
  // off the shell. The caller checks that it is not in a <webview> guest; see
  // BrowserPageThrottle::MaybeCreateAndAdd.
  static void MaybeAdd(content::NavigationThrottleRegistry& registry);

  explicit ShellNavigationThrottle(
      content::NavigationThrottleRegistry& registry);
  ShellNavigationThrottle(const ShellNavigationThrottle&) = delete;
  ShellNavigationThrottle& operator=(const ShellNavigationThrottle&) = delete;
  ~ShellNavigationThrottle() override;

  // content::NavigationThrottle:
  ThrottleCheckResult WillStartRequest() override;
  const char* GetNameForLogging() override;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_NAVIGATION_THROTTLE_H_
