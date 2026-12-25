// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <optional>
#include <string>
#include <vector>

#include "components/domicile/common/domicile_scheme.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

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
  const std::vector<std::string> names{"sound", "read-pages"};
  EXPECT_THAT(AllowedUnasked(*ShellPackageListing(MyShell(), names)),
              Optional(ElementsAre(wire::Permission::kSound)));

  // The user is not asked about a shell that came with Domicile, and one with
  // no list may use everything.
  EXPECT_THAT(
      AllowedUnasked(*ShellPackageListing(
          wire::ShellPackage{.bundled = true, .spec = "manganese"}, names)),
      Optional(
          ElementsAre(wire::Permission::kSound, wire::Permission::kReadPages)));
  EXPECT_EQ(AllowedUnasked(MyShell()), std::nullopt);
  EXPECT_EQ(AllowedUnasked(std::nullopt), std::nullopt);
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
      MyShell(), std::vector<std::string>{"downloads", "read-pages"});
  const AllowedPermissions allowed = AllowedUnasked(*listed);
  EXPECT_EQ(ShellRefusal(*listed, allowed, wire::Permission::kDownloads),
            std::nullopt);
  EXPECT_THAT(ShellRefusal(*listed, allowed, wire::Permission::kReadPages),
              Optional(HasSubstr("has not been allowed \"read-pages\"")));
  EXPECT_THAT(ShellRefusal(*listed, allowed, wire::Permission::kFiles),
              Optional(HasSubstr("my-shell needs \"files\"")));
  EXPECT_EQ(
      ShellRefusal(*listed, listed->permissions, wire::Permission::kReadPages),
      std::nullopt);
}

TEST(ShellPackageTest, NeverAllowsWhatAListLeavesOut) {
  const auto listed =
      ShellPackageListing(MyShell(), std::vector<std::string>{"sound"});
  EXPECT_THAT(ShellRefusal(*listed, /*allowed=*/std::nullopt,
                           wire::Permission::kReadPages),
              Optional(HasSubstr("my-shell needs \"read-pages\"")));
}

TEST(ShellPackageTest, RefusesNothingToAShellWithNoList) {
  EXPECT_EQ(ShellRefusal(MyShell(), AllowedUnasked(MyShell()),
                         wire::Permission::kReadPages),
            std::nullopt);
  EXPECT_EQ(
      ShellRefusal(std::nullopt, std::nullopt, wire::Permission::kReadPages),
      std::nullopt);
}

}  // namespace
}  // namespace domicile
