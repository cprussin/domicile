// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_site_throttle.h"

#include <memory>
#include <optional>

#include "base/logging.h"
#include "components/domicile/browser/agent_site.h"
#include "components/domicile/browser/web_view_guest.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/navigation_throttle_registry.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "third_party/blink/public/common/tokens/tokens.h"
#include "url/origin.h"

namespace domicile {
namespace {

// The site the page that started `navigation` is kept on, if one did and it is.
std::optional<url::Origin> InitiatorSite(
    content::NavigationHandle& navigation) {
  const std::optional<blink::LocalFrameToken>& frame =
      navigation.GetInitiatorFrameToken();
  if (!frame.has_value()) {
    return std::nullopt;
  }
  content::RenderFrameHost* initiator =
      content::RenderFrameHost::FromFrameToken(
          content::GlobalRenderFrameHostToken(
              navigation.GetInitiatorProcessId(), *frame));
  // It may be gone.
  if (initiator == nullptr) {
    return std::nullopt;
  }
  const WebViewGuest* guest = WebViewGuest::Around(
      content::WebContents::FromRenderFrameHost(initiator));
  return guest == nullptr ? std::nullopt : guest->agent_site();
}

}  // namespace

// static
void AgentSiteThrottle::Add(content::NavigationThrottleRegistry& registry) {
  registry.AddThrottle(std::make_unique<AgentSiteThrottle>(registry));
}

AgentSiteThrottle::AgentSiteThrottle(
    content::NavigationThrottleRegistry& registry)
    : content::NavigationThrottle(registry) {}

AgentSiteThrottle::~AgentSiteThrottle() = default;

content::NavigationThrottle::ThrottleCheckResult
AgentSiteThrottle::WillStartRequest() {
  initiator_site_ = InitiatorSite(*navigation_handle());
  return Check(/*redirect=*/false);
}

content::NavigationThrottle::ThrottleCheckResult
AgentSiteThrottle::WillRedirectRequest() {
  return Check(/*redirect=*/true);
}

content::NavigationThrottle::ThrottleCheckResult AgentSiteThrottle::Check(
    bool redirect) {
  content::NavigationHandle& navigation = *navigation_handle();
  // A guest's navigation, so there is a guest; see Add.
  const std::optional<url::Origin>& own =
      WebViewGuest::FromWebContents(navigation.GetWebContents())->agent_site();
  const std::optional<url::Origin>& site =
      own.has_value() ? own : initiator_site_;
  if (!site.has_value() ||
      !LeavesAgentSite(*site, navigation.GetURL(),
                       {.main_frame = navigation.IsInPrimaryMainFrame(),
                        .renderer_initiated = navigation.IsRendererInitiated(),
                        .redirect = redirect})) {
    return PROCEED;
  }
  // The agent site guard greps for this.
  LOG(INFO) << "domicile: an agent is kept on " << site->Serialize()
            << "; canceled its page's navigation to "
            << navigation.GetURL().possibly_invalid_spec() << ".";
  return CANCEL_AND_IGNORE;
}

const char* AgentSiteThrottle::GetNameForLogging() {
  return "DomicileAgentSiteThrottle";
}

}  // namespace domicile
