// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_local_files_throttle.h"

#include <memory>

#include "base/logging.h"
#include "components/domicile/browser/agent_local_files.h"
#include "components/domicile/browser/web_view_guest.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/navigation_throttle_registry.h"
#include "content/public/browser/render_frame_host.h"
#include "url/gurl.h"

namespace domicile {

// static
void AgentLocalFilesThrottle::Add(
    content::NavigationThrottleRegistry& registry) {
  registry.AddThrottle(std::make_unique<AgentLocalFilesThrottle>(registry));
}

AgentLocalFilesThrottle::AgentLocalFilesThrottle(
    content::NavigationThrottleRegistry& registry)
    : content::NavigationThrottle(registry) {}

AgentLocalFilesThrottle::~AgentLocalFilesThrottle() = default;

content::NavigationThrottle::ThrottleCheckResult
AgentLocalFilesThrottle::WillStartRequest() {
  content::NavigationHandle& navigation = *navigation_handle();
  // A guest's navigation, so there is a guest; see Add.
  const WebViewGuest& guest =
      *WebViewGuest::FromWebContents(navigation.GetWebContents());
  if (!navigation.IsRendererInitiated() || !guest.agent_keeps_to_file()) {
    return PROCEED;
  }
  // The frame that navigates, which may not be the page's own.
  const content::RenderFrameHost* frame = content::RenderFrameHost::FromID(
      navigation.GetPreviousRenderFrameHostId());
  const GURL from = frame == nullptr ? GURL() : frame->GetLastCommittedURL();
  if (!LeadsToAnotherFile(from, navigation.GetURL())) {
    return PROCEED;
  }
  // Names no file: the log may be shared. The agent local file guard greps for
  // this.
  LOG(INFO) << "domicile: an agent in browser window " << guest.window_id()
            << " was kept on the local file it shows.";
  return CANCEL_AND_IGNORE;
}

const char* AgentLocalFilesThrottle::GetNameForLogging() {
  return "DomicileAgentLocalFilesThrottle";
}

}  // namespace domicile
