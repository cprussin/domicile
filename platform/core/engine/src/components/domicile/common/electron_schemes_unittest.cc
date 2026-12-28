// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/electron_schemes.h"

#include <algorithm>
#include <string>
#include <vector>

#include "base/command_line.h"
#include "base/types/expected.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"
#include "url/url_util.h"

namespace domicile {
namespace {

TEST(ElectronSchemesTest, AnAppHandlesTheWebsSchemesAndItsOwn) {
  EXPECT_TRUE(IsElectronHandleableScheme("https"));
  EXPECT_TRUE(IsElectronHandleableScheme("http"));
  EXPECT_TRUE(IsElectronHandleableScheme("file"));
  EXPECT_TRUE(IsElectronHandleableScheme("app"));
  EXPECT_TRUE(IsElectronHandleableScheme("cowork-artifact"));
  EXPECT_TRUE(IsElectronHandleableScheme("vscode-file"));
  EXPECT_FALSE(IsElectronHandleableScheme(""));
  EXPECT_FALSE(IsElectronHandleableScheme("App"));
  EXPECT_FALSE(IsElectronHandleableScheme("1app"));
  EXPECT_FALSE(IsElectronHandleableScheme("a b"));
  for (const char* scheme :
       {"about", "blob", "chrome", "chrome-extension", "chrome-untrusted",
        "data", "devtools", "domicile", "filesystem", "javascript",
        "view-source", "ws", "wss"}) {
    EXPECT_FALSE(IsElectronHandleableScheme(scheme)) << scheme;
  }
}

TEST(ElectronSchemesTest, ParsesEachSchemeWithItsPrivileges) {
  EXPECT_EQ(ParseElectronSchemes(
                "app:standard,secure;cowork-artifact:standard,secure,"
                "supportFetchAPI,corsEnabled,bypassCSP,allowServiceWorkers;"
                "claude-media:"),
            (std::vector<ElectronScheme>{
                {.scheme = "app", .standard = true, .secure = true},
                {.scheme = "cowork-artifact",
                 .standard = true,
                 .secure = true,
                 .bypass_csp = true,
                 .cors_enabled = true,
                 .supports_fetch = true,
                 .allows_service_workers = true},
                {.scheme = "claude-media"},
            }));
}

TEST(ElectronSchemesTest, NothingIsNoSchemes) {
  EXPECT_EQ(ParseElectronSchemes(""), std::vector<ElectronScheme>{});
}

TEST(ElectronSchemesTest, KnowsThePrivilegesItDoesNotGrant) {
  // Electron's own names for them, which the engine does not grant yet.
  EXPECT_EQ(ParseElectronSchemes("app:standard,stream,codeCache"),
            (std::vector<ElectronScheme>{{.scheme = "app", .standard = true}}));
}

TEST(ElectronSchemesTest, RefusesWhatNoAppMayRegister) {
  for (const char* value :
       {"http:standard", "https:secure", "file:standard", "domicile:standard",
        "chrome:secure", "App:standard", "app", "app:standard;app:secure",
        "app:standard,flying", "app:standard;", ";app:standard"}) {
    EXPECT_FALSE(ParseElectronSchemes(value).has_value()) << value;
  }
}

TEST(ElectronSchemesTest, TheirValueReadsBack) {
  const std::vector<ElectronScheme> schemes = {{.scheme = "app",
                                                .standard = true,
                                                .secure = true,
                                                .bypass_csp = true,
                                                .cors_enabled = true,
                                                .supports_fetch = true,
                                                .allows_service_workers = true},
                                               {.scheme = "vector"}};
  EXPECT_EQ(ElectronSchemesValue(schemes),
            "app:standard,secure,bypassCSP,corsEnabled,supportFetchAPI,"
            "allowServiceWorkers;vector:");
  EXPECT_EQ(ParseElectronSchemes(ElectronSchemesValue(schemes)), schemes);
  EXPECT_EQ(ElectronSchemesValue({}), "");
}

TEST(ElectronSchemesTest, OneAddedOnceTheListsAreLockedIsRegistered) {
  url::ScopedSchemeRegistryForTests scoped_registry;
  url::LockSchemeRegistries();
  const GURL before("late-app://notes/page");
  EXPECT_FALSE(before.IsStandard());
  EXPECT_TRUE(url::Origin::Create(before).opaque());
  const std::vector<std::string>& held = url::GetSecureSchemes();
  const size_t secure = held.size();

  AddElectronSchemes({{.scheme = "late-app",
                       .standard = true,
                       .secure = true,
                       .cors_enabled = true,
                       .allows_service_workers = true}});

  EXPECT_EQ(url::Origin::Create(GURL("late-app://notes/page")).Serialize(),
            "late-app://notes");
  EXPECT_TRUE(std::ranges::contains(url::GetSecureSchemes(), "late-app"));
  EXPECT_TRUE(std::ranges::contains(url::GetCorsEnabledSchemes(), "late-app"));
  EXPECT_FALSE(
      std::ranges::contains(url::GetCSPBypassingSchemes(), "late-app"));
  EXPECT_TRUE(
      std::ranges::contains(url::GetAppServiceWorkerSchemes(), "late-app"));
  // A list somebody read before stays whole.
  EXPECT_EQ(held.size(), secure);

  // Again, as the app's next run asks: registered once.
  AddElectronSchemes({{.scheme = "late-app", .secure = true}});
  EXPECT_EQ(std::ranges::count(url::GetSecureSchemes(), "late-app"), 1);
}

TEST(ElectronSchemesTest, ReadsTheSwitch) {
  base::CommandLine command_line(base::CommandLine::NO_PROGRAM);
  EXPECT_EQ(ElectronSchemesIn(command_line), std::vector<ElectronScheme>{});
  command_line.AppendSwitchASCII(kDomicileElectronSchemesSwitch,
                                 "app:standard");
  EXPECT_EQ(ElectronSchemesIn(command_line),
            (std::vector<ElectronScheme>{{.scheme = "app", .standard = true}}));
}

TEST(ElectronSchemesTest, ABadSwitchRegistersNone) {
  base::CommandLine command_line(base::CommandLine::NO_PROGRAM);
  command_line.AppendSwitchASCII(kDomicileElectronSchemesSwitch,
                                 "app:standard;https:secure");
  EXPECT_EQ(ElectronSchemesIn(command_line), std::vector<ElectronScheme>{});
}

}  // namespace
}  // namespace domicile
