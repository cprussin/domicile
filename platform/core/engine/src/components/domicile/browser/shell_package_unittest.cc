// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <optional>
#include <string>
#include <vector>

#include "components/domicile/common/domicile_scheme.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"
#include "url/url_util.h"

namespace domicile {
namespace {

using ::testing::ElementsAre;
using ::testing::HasSubstr;
using ::testing::IsEmpty;
using ::testing::Optional;

wire::ShellPackage MyShell() {
  return {.spec = "my-shell"};
}

TEST(ShellPackageTest, HoldsWhatThePackageLists) {
  const auto package = ShellPackageListing(
      MyShell(), std::vector<std::string>{"sound", "keep-awake"});
  ASSERT_TRUE(package.has_value());
  EXPECT_EQ(package->spec, "my-shell");
  EXPECT_THAT(package->permissions,
              Optional(ElementsAre(wire::Permission::kSound,
                                   wire::Permission::kKeepAwake)));
}

TEST(ShellPackageTest, TellsAnEmptyListFromNone) {
  // None allows everything, and an empty one nothing.
  EXPECT_THAT(
      ShellPackageListing(MyShell(), std::vector<std::string>())->permissions,
      Optional(IsEmpty()));
  EXPECT_EQ(ShellPackageListing(MyShell(), std::nullopt)->permissions,
            std::nullopt);
}

TEST(ShellPackageTest, SaysWhichNameIsNoPermission) {
  const auto package = ShellPackageListing(
      MyShell(), std::vector<std::string>{"sound", "everything"});
  ASSERT_FALSE(package.has_value());
  EXPECT_THAT(package.error(), HasSubstr("my-shell lists \"everything\""));
}

TEST(ShellPackageTest, KeepsTheNameAndWhetherItCameWithDomicile) {
  const wire::ShellPackage manganese{
      .bundled = true, .name = "manganese", .spec = "/opt/manganese"};
  const auto package =
      ShellPackageListing(manganese, std::vector<std::string>{"sound"});
  ASSERT_TRUE(package.has_value());
  EXPECT_EQ(package->bundled, true);
  EXPECT_EQ(package->name, "manganese");
}

TEST(ShellPackageTest, WaitsForTheUserBeforeMoreThanTheEveryday) {
  const std::vector<std::string> names{"sound", "signed-in-pages"};
  EXPECT_THAT(AllowedUnasked(*ShellPackageListing(MyShell(), names)).allowed,
              Optional(ElementsAre(wire::Permission::kSound)));

  // The user is not asked about a shell that came with Domicile, and one with
  // no list may use everything.
  EXPECT_THAT(
      AllowedUnasked(
          *ShellPackageListing(
              wire::ShellPackage{.bundled = true, .spec = "manganese"}, names))
          .allowed,
      Optional(
          ElementsAre(wire::Permission::kSound, wire::Permission::kSignedInPages)));
  EXPECT_EQ(AllowedUnasked(MyShell()), AllowedPermissions());
  EXPECT_EQ(AllowedUnasked(std::nullopt), AllowedPermissions());
}

// A host of its own is an origin of its own, and so storage of its own.
TEST(ShellPackageTest, ServesALimitedShellFromAHostOfItsOwn) {
  const auto limited = [](const char* spec) {
    return ShellHostFor(*ShellPackageListing(wire::ShellPackage{.spec = spec},
                                             std::vector<std::string>{}));
  };
  EXPECT_TRUE(IsShellHost(limited("harbor")));
  EXPECT_NE(limited("harbor"), kDomicileShellHost);
  EXPECT_EQ(limited("harbor"), limited("harbor"));
  EXPECT_NE(limited("harbor"), limited("cove"));

  EXPECT_EQ(ShellHostFor(std::nullopt), kDomicileShellHost);
  EXPECT_EQ(ShellHostFor(MyShell()), kDomicileShellHost);
  EXPECT_EQ(ShellHostFor(*ShellPackageListing(
                wire::ShellPackage{.bundled = true, .spec = "manganese"},
                std::vector<std::string>{"sound"})),
            kDomicileShellHost);
}

TEST(ShellPackageTest, RefusesWhatIsNotListedOrNotAllowed) {
  const auto listed = ShellPackageListing(
      MyShell(), std::vector<std::string>{"downloads", "signed-in-pages"});
  const AllowedPermissions allowed = AllowedUnasked(*listed);
  EXPECT_EQ(ShellRefusal(*listed, allowed, wire::Permission::kDownloads),
            std::nullopt);
  EXPECT_THAT(ShellRefusal(*listed, allowed, wire::Permission::kSignedInPages),
              Optional(HasSubstr("has not been allowed \"signed-in-pages\"")));
  EXPECT_THAT(ShellRefusal(*listed, allowed, wire::Permission::kFiles),
              Optional(HasSubstr("my-shell needs \"files\"")));
  EXPECT_EQ(
      ShellRefusal(*listed, AllowedPermissions{.allowed = listed->permissions},
                   wire::Permission::kSignedInPages),
      std::nullopt);
}

TEST(ShellPackageTest, NeverAllowsWhatAListLeavesOut) {
  const auto listed =
      ShellPackageListing(MyShell(), std::vector<std::string>{"sound"});
  EXPECT_THAT(
      ShellRefusal(*listed, AllowedPermissions(), wire::Permission::kSignedInPages),
      Optional(HasSubstr("my-shell needs \"signed-in-pages\"")));
}

PermissionUse Reading(const char* page) {
  return PermissionUse(wire::Permission::kSignedInPages,
                       url::Origin::Create(GURL(page)));
}

wire::ShellPackage ReadsMail(bool bundled) {
  return *ShellPackageListing(
      wire::ShellPackage{.bundled = bundled, .spec = "my-shell"},
      std::vector<std::string>{},
      {"https://mail.example.com"});
}

TEST(ShellPackageTest, AllowsASiteAndNoOther) {
  const wire::ShellPackage listed = ReadsMail(/*bundled=*/true);
  const AllowedPermissions allowed = AllowedUnasked(listed);
  EXPECT_EQ(
      ShellRefusal(listed, allowed, Reading("https://mail.example.com/inbox")),
      std::nullopt);
  for (const char* other :
       {"http://mail.example.com/", "https://mail.example.com:8443/",
        "https://example.com/", "https://a.mail.example.com/", "about:blank",
        "data:text/html,hi"}) {
    EXPECT_THAT(ShellRefusal(listed, allowed, Reading(other)),
                Optional(HasSubstr("domicile.sites")))
        << other;
  }
  // A sandboxed page of the site's own is not the site.
  EXPECT_NE(
      ShellRefusal(
          listed, allowed,
          PermissionUse(wire::Permission::kSignedInPages,
                        url::Origin::Create(GURL("https://mail.example.com/"))
                            .DeriveNewOpaqueOrigin())),
      std::nullopt);
  EXPECT_NE(ShellRefusal(listed, allowed, wire::Permission::kSignedInPages),
            std::nullopt);
}

TEST(ShellPackageTest, WaitsForTheUserBeforeASite) {
  const wire::ShellPackage listed = ReadsMail(/*bundled=*/false);
  const PermissionUse reading = Reading("https://mail.example.com/");
  EXPECT_THAT(
      ShellRefusal(listed, AllowedUnasked(listed), reading),
      Optional(HasSubstr(
          "not been allowed \"signed-in-pages\" on https://mail.example.com")));
  EXPECT_EQ(ShellRefusal(
                listed,
                AllowedPermissions{.allowed = std::vector<wire::Permission>(),
                                   .sites = listed.sites},
                reading),
            std::nullopt);
}

TEST(ShellPackageTest, APermissionForEverySiteIsOneForEach) {
  const auto listed = ShellPackageListing(
      wire::ShellPackage{.bundled = true, .spec = "my-shell"},
      std::vector<std::string>{"signed-in-pages"});
  for (const char* page : {"https://example.com/", "about:blank"}) {
    EXPECT_EQ(ShellRefusal(*listed, AllowedUnasked(*listed), Reading(page)),
              std::nullopt)
        << page;
  }
}

TEST(ShellPackageTest, EverySiteIsNoFileNoAppAndNoExtension) {
  // As ChromeContentClient does: an unknown scheme's origin is opaque.
  url::ScopedSchemeRegistryForTests registry;
  url::AddStandardScheme(kDomicileScheme, url::SCHEME_WITH_HOST);
  url::AddStandardScheme("chrome-extension", url::SCHEME_WITH_HOST);
  constexpr char kFile[] = "file:///home/user/.ssh/id_ed25519";
  constexpr char kApp[] = "domicile://app-3f34b27d8967e876d882c16c62df92be/";
  const auto listed = ShellPackageListing(
      MyShell(),
      std::vector<std::string>{"signed-in-pages", "files", "programs"});
  AllowedPermissions allowed{.allowed = std::vector<wire::Permission>{
                                 wire::Permission::kSignedInPages}};
  EXPECT_EQ(ShellRefusal(*listed, allowed, Reading("https://example.com/")),
            std::nullopt);
  EXPECT_THAT(ShellRefusal(*listed, allowed, Reading(kFile)),
              Optional(HasSubstr("has not been allowed \"files\"")));
  EXPECT_THAT(ShellRefusal(*listed, allowed, Reading(kApp)),
              Optional(HasSubstr("has not been allowed \"programs\"")));
  EXPECT_THAT(
      ShellRefusal(*listed, allowed,
                   Reading("chrome-extension://"
                           "aeblfdkhhhdcdjpifhhbdiojplfjncoa/popup.html")),
      Optional(HasSubstr("has not been allowed \"programs\"")));
  // A website's PDF is in a frame of the viewer's.
  EXPECT_EQ(
      ShellRefusal(*listed, allowed,
                   Reading("chrome-extension://"
                           "mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html")),
      std::nullopt);
  // A sandboxed frame of a file's is the file's.
  EXPECT_NE(ShellRefusal(*listed, allowed,
                         PermissionUse(wire::Permission::kSignedInPages,
                                       url::Origin::Create(GURL(kFile))
                                           .DeriveNewOpaqueOrigin())),
            std::nullopt);

  allowed.allowed = listed->permissions;
  EXPECT_EQ(ShellRefusal(*listed, allowed, Reading(kFile)), std::nullopt);
  EXPECT_EQ(ShellRefusal(*listed, allowed, Reading(kApp)), std::nullopt);
}

TEST(ShellPackageTest, AnAppsPageWithNoOriginIsNoSite) {
  const GURL app("some-app://main/index.html");
  const auto listed =
      ShellPackageListing(MyShell(), std::vector<std::string>{
                                         "signed-in-pages", "programs"});
  const AllowedPermissions allowed{.allowed = std::vector<wire::Permission>{
                                       wire::Permission::kSignedInPages}};
  const auto refusal = [&](const GURL& url, const url::Origin& origin,
                           bool is_main_frame = true) {
    return ShellRefusal(*listed, allowed,
                        ReadingFrame(url, origin, is_main_frame));
  };
  const auto needs_programs =
      Optional(HasSubstr("has not been allowed \"programs\""));
  const url::Origin site = url::Origin::Create(GURL("https://example.com/"));
  // Opened by the app, and by a website it signs in at.
  EXPECT_THAT(refusal(app, url::Origin::Create(app)), needs_programs);
  EXPECT_THAT(refusal(app, url::Origin::Resolve(app, site)), needs_programs);
  // What the app's page writes in a window of its own.
  EXPECT_THAT(refusal(GURL("about:blank"), url::Origin::Create(app)),
              needs_programs);
  const GURL data("data:text/html,hello");
  for (const GURL& url : {GURL(), GURL("about:blank"), data}) {
    SCOPED_TRACE(url.possibly_invalid_spec());
    EXPECT_THAT(refusal(url, url::Origin::Resolve(app, site)), needs_programs);
    // A frame in a site's page.
    EXPECT_EQ(refusal(url, url::Origin::Resolve(data, site),
                      /*is_main_frame=*/false),
              std::nullopt);
  }

  EXPECT_EQ(refusal(GURL("https://example.com/"), site), std::nullopt);
  EXPECT_EQ(refusal(GURL("about:blank"), site), std::nullopt);
  // A site's window that has loaded nothing yet.
  EXPECT_EQ(refusal(GURL(), site), std::nullopt);
}

TEST(ShellPackageTest, DomicilesOwnShellShowsHintsInItsApps) {
  url::ScopedSchemeRegistryForTests registry;
  url::AddStandardScheme(kDomicileScheme, url::SCHEME_WITH_HOST);
  const auto bundled = ShellPackageListing(
      wire::ShellPackage{.bundled = true, .spec = "my-shell"},
      std::vector<std::string>{"signed-in-pages"});
  EXPECT_EQ(
      ShellRefusal(*bundled, AllowedUnasked(*bundled),
                   Reading("domicile://app-3f34b27d8967e876d882c16c62df92be/")),
      std::nullopt);
}

TEST(ShellPackageTest, SaysWhatIsNoSite) {
  for (const char* site :
       {"http://mail.example.com", "https://mail.example.com/",
        "https://*.example.com/", "https://Mail.example.com", "null", ""}) {
    EXPECT_THAT(
        ShellPackageListing(MyShell(), std::vector<std::string>{}, {site})
            .error(),
        HasSubstr("not a site"))
        << site;
  }
}

TEST(ShellPackageTest, RefusesNothingToAShellWithNoList) {
  EXPECT_EQ(ShellRefusal(MyShell(), AllowedUnasked(MyShell()),
                         wire::Permission::kSignedInPages),
            std::nullopt);
  EXPECT_EQ(ShellRefusal(std::nullopt, AllowedPermissions(),
                         wire::Permission::kSignedInPages),
            std::nullopt);
}

}  // namespace
}  // namespace domicile
