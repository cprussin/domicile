// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <optional>
#include <string>
#include <vector>

#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::ElementsAre;
using ::testing::HasSubstr;
using ::testing::IsEmpty;
using ::testing::Optional;

TEST(ShellPackageTest, HoldsWhatThePackageLists) {
  const auto package = ShellPackageListing(
      "my-shell", std::vector<std::string>{"sound", "keep-awake"});
  ASSERT_TRUE(package.has_value());
  EXPECT_EQ(package->spec, "my-shell");
  EXPECT_THAT(package->permissions,
              Optional(ElementsAre(wire::Permission::kSound,
                                   wire::Permission::kKeepAwake)));
}

TEST(ShellPackageTest, TellsAnEmptyListFromNone) {
  // None allows everything, and an empty one nothing.
  EXPECT_THAT(
      ShellPackageListing("my-shell", std::vector<std::string>())->permissions,
      Optional(IsEmpty()));
  EXPECT_EQ(ShellPackageListing("my-shell", std::nullopt)->permissions,
            std::nullopt);
}

TEST(ShellPackageTest, SaysWhichNameIsNoPermission) {
  const auto package = ShellPackageListing(
      "my-shell", std::vector<std::string>{"sound", "everything"});
  ASSERT_FALSE(package.has_value());
  EXPECT_THAT(package.error(), HasSubstr("my-shell lists \"everything\""));
}

}  // namespace
}  // namespace domicile
