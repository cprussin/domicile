// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_site.h"

#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

constexpr NavigationStep kPagesOwn = {.main_frame = true,
                                      .renderer_initiated = true};

url::Origin Site() {
  return url::Origin::Create(GURL("https://example.com"));
}

TEST(AgentSiteTest, OnlyItsOriginIsOnIt) {
  EXPECT_TRUE(IsOnAgentSite(Site(), GURL("https://EXAMPLE.com:443/issues")));
  // Chromium reads the backslash as `/`, so the host is other.test.
  for (const char* url :
       {"https://other.test\\@example.com/", "https://other.test/",
        "https://example.com@other.test/", "http://example.com/",
        "javascript:alert(1)", "about:blank", "not an address"}) {
    EXPECT_FALSE(IsOnAgentSite(Site(), GURL(url))) << url;
  }
}

TEST(AgentSiteTest, APageMovesWithinItsSite) {
  EXPECT_FALSE(
      LeavesAgentSite(Site(), GURL("https://example.com/issues"), kPagesOwn));
  EXPECT_FALSE(
      LeavesAgentSite(Site(), GURL("https://example.com:443/"), kPagesOwn));
}

TEST(AgentSiteTest, APageLeavesForAnotherOrigin) {
  for (const char* url :
       {"https://other.test/", "https://mail.example.com/",
        "http://example.com/", "https://example.com:8443/", "about:blank",
        "data:text/html,hi", "domicile://shell/"}) {
    EXPECT_TRUE(LeavesAgentSite(Site(), GURL(url), kPagesOwn)) << url;
  }
}

TEST(AgentSiteTest, ARedirectLeavesWhoeverStartedIt) {
  EXPECT_TRUE(LeavesAgentSite(Site(), GURL("https://other.test/"),
                              {.main_frame = true, .redirect = true}));
  EXPECT_FALSE(LeavesAgentSite(Site(), GURL("https://example.com/next"),
                               {.main_frame = true, .redirect = true}));
}

TEST(AgentSiteTest, TheUsersOwnNavigationGoesAnywhere) {
  EXPECT_FALSE(LeavesAgentSite(Site(), GURL("https://other.test/"),
                               {.main_frame = true}));
}

TEST(AgentSiteTest, ASubframeGoesAnywhere) {
  EXPECT_FALSE(LeavesAgentSite(Site(), GURL("https://other.test/"),
                               {.renderer_initiated = true, .redirect = true}));
}

}  // namespace
}  // namespace domicile
