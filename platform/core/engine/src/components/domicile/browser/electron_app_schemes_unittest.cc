// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_app_schemes.h"

#include <algorithm>
#include <vector>

#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/url_util.h"

namespace domicile {
namespace {

// The process's one list keeps what each test adds, so each has its own names.

TEST(ElectronAppSchemesTest, OneAnAppAddsIsListedAndRegistered) {
  url::ScopedSchemeRegistryForTests scoped_registry;
  const ElectronScheme notes = {.scheme = "listed-notes", .standard = true};

  AddElectronAppSchemes({notes});

  EXPECT_TRUE(std::ranges::contains(ElectronAppSchemes(), notes));
  EXPECT_TRUE(GURL("listed-notes://a/").IsStandard());
}

TEST(ElectronAppSchemesTest, OneTwoAppsAddHasWhatEitherAskedFor) {
  url::ScopedSchemeRegistryForTests scoped_registry;

  AddElectronAppSchemes({{.scheme = "shared-media", .standard = true}});
  AddElectronAppSchemes({{.scheme = "shared-media",
                          .supports_fetch = true,
                          .allows_service_workers = true}});

  const std::vector<ElectronScheme> schemes = ElectronAppSchemes();
  EXPECT_EQ(std::ranges::count(schemes, "shared-media",
                               &ElectronScheme::scheme),
            1);
  EXPECT_TRUE(std::ranges::contains(
      schemes, ElectronScheme{.scheme = "shared-media",
                              .standard = true,
                              .supports_fetch = true,
                              .allows_service_workers = true}));
  EXPECT_TRUE(
      std::ranges::contains(url::GetAppServiceWorkerSchemes(), "shared-media"));
}

}  // namespace
}  // namespace domicile
