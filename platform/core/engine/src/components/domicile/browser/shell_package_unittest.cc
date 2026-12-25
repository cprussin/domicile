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
