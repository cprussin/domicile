// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_navigation_throttle.h"

#include <memory>

#include "base/logging.h"
#include "components/domicile/browser/shell_origin.h"
#include "components/domicile/browser/shell_source.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/navigation_throttle_registry.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

// Whether the shell's page is the one `navigation` replaces.
bool ReplacesTheShells(content::NavigationHandle& navigation) {
  return IsShellOrigin(navigation.GetWebContents()
                           ->GetPrimaryMainFrame()
                           ->GetLastCommittedOrigin());
}

// Whether the shell's page started `navigation`, or is the page it replaces.
bool IsTheShells(content::NavigationHandle& navigation) {
  return IsShellOrigin(
             navigation.GetInitiatorOrigin().value_or(url::Origin())) ||
         ReplacesTheShells(navigation);
}

// Whether `address` is the shell's that is served now. Another shell's holds
// what that shell stored.
bool IsTheServedShells(const GURL& address) {
  return IsShellAddress(address) &&
         address.host() == ShellSource::Get().Host();
}

}  // namespace

// static
void ShellNavigationThrottle::MaybeAdd(
    content::NavigationThrottleRegistry& registry) {
  content::NavigationHandle& navigation = registry.GetNavigationHandle();
  // The browser's own navigations are the user's or Domicile's. In a window of
  // its own, as a link clicked with Ctrl held opens, even the shell's address is
  // refused: that page would stay when another shell loads.
  if (navigation.IsInOutermostMainFrame() && navigation.IsRendererInitiated() &&
      IsTheShells(navigation) &&
      !(ReplacesTheShells(navigation) &&
        IsTheServedShells(navigation.GetURL()))) {
    registry.AddThrottle(std::make_unique<ShellNavigationThrottle>(registry));
  }
}

ShellNavigationThrottle::ShellNavigationThrottle(
    content::NavigationThrottleRegistry& registry)
    : content::NavigationThrottle(registry) {}

ShellNavigationThrottle::~ShellNavigationThrottle() = default;

content::NavigationThrottle::ThrottleCheckResult
ShellNavigationThrottle::WillStartRequest() {
  LOG(WARNING) << "domicile: the shell's page may not navigate to "
               << navigation_handle()->GetURL().possibly_invalid_spec()
               << "; it is canceled. Show a site in a <webview>.";
  return CANCEL;
}

const char* ShellNavigationThrottle::GetNameForLogging() {
  return "DomicileShellNavigationThrottle";
}

}  // namespace domicile
