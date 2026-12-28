// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_source.h"

#include <optional>
#include <string>
#include <vector>

#include "base/command_line.h"
#include "base/files/file_path.h"
#include "components/domicile/common/domicile_scheme.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/url_util.h"

namespace domicile {
namespace {

using ::testing::ElementsAre;
using ::testing::IsEmpty;
using ::testing::Optional;

// The command line seeds the shell, no command line means no shell, and Set
// replaces the shell at runtime.

base::CommandLine WithShell(const std::string& root,
                            const std::string& module) {
  base::CommandLine command_line(base::CommandLine::NO_PROGRAM);
  command_line.AppendSwitchPath(kDomicileShellRootSwitch,
                                base::FilePath(root));
  command_line.AppendSwitchASCII(kDomicileShellModuleSwitch, module);
  return command_line;
}

TEST(ShellSourceTest, StartsOutWhereTheCommandLineSaid) {
  const ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  EXPECT_EQ(source.Root(), base::FilePath("/opt/domicile/shell"));
  EXPECT_EQ(source.Module(), "shell.js");
}

TEST(ShellSourceTest, ReadsFilesOutOfTheRootUnlessTold) {
  const ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  EXPECT_EQ(source.Files(), ShellFiles::kDirectory);
}

TEST(ShellSourceTest, StartsOnADevServerWhenTheCommandLineSaid) {
  // An engine restarted under `domicile dev` keeps asking the dev server.
  base::CommandLine command_line =
      WithShell("/run/user/1000/domicile-dev.sock", "@domicile/shell.js");
  command_line.AppendSwitch(kDomicileShellDevServerSwitch);
  const ShellSource source(command_line);
  EXPECT_EQ(source.Files(), ShellFiles::kDevServer);
}

TEST(ShellSourceTest, HoldsNothingWhenTheCommandLineSaidNothing) {
  // No default shell: empty values make ShellURLLoaderFactory fail visibly.
  // Braces avoid the most vexing parse: with parentheses this declares a
  // function.
  const ShellSource source{base::CommandLine(base::CommandLine::NO_PROGRAM)};
  EXPECT_TRUE(source.Root().empty());
  EXPECT_TRUE(source.Module().empty());
}

TEST(ShellSourceTest, TakesANewShellWholesale) {
  // `domicile load-shell` changes both the root and the module.
  ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  source.Set(base::FilePath("/home/someone/desktop/dist"), "desktop.js",
             ShellFiles::kDirectory, {}, std::nullopt);
  EXPECT_EQ(source.Root(), base::FilePath("/home/someone/desktop/dist"));
  EXPECT_EQ(source.Module(), "desktop.js");

  source.Set(base::FilePath("/run/user/1000/domicile-dev.sock"),
             "@domicile/shell.js", ShellFiles::kDevServer, {}, std::nullopt);
  EXPECT_EQ(source.Files(), ShellFiles::kDevServer);
}

TEST(ShellSourceTest, StartsWithTheOriginsTheCommandLineNamed) {
  base::CommandLine command_line =
      WithShell("/opt/domicile/shell", "shell.js");
  command_line.AppendSwitchASCII(
      kDomicileShellOriginsSwitch,
      "https://api.example.com,wss://live.example.com");
  EXPECT_THAT(ShellSource(command_line).Origins(),
              ElementsAre("https://api.example.com", "wss://live.example.com"));
}

TEST(ShellSourceTest, KeepsNoOriginOfTheShellBefore) {
  ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  EXPECT_THAT(source.Origins(), IsEmpty());
  source.Set(base::FilePath("/home/someone/desktop/dist"), "desktop.js",
             ShellFiles::kDirectory, {"https://api.example.com"},
             std::nullopt);
  EXPECT_THAT(source.Origins(), ElementsAre("https://api.example.com"));
  source.Set(base::FilePath("/opt/domicile/shell"), "shell.js",
             ShellFiles::kDirectory, {}, std::nullopt);
  EXPECT_THAT(source.Origins(), IsEmpty());
}

TEST(ShellSourceTest, ServesEachLimitedShellAtItsOwnAddress) {
  url::ScopedSchemeRegistryForTests scheme_registry;
  url::AddStandardScheme(kDomicileScheme, url::SCHEME_WITH_HOST);
  const GURL shell("domicile://shell/?kind=a");
  ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  EXPECT_EQ(source.Served(shell), shell);
  // With its `#`, the navigation to a rebuilt shell would load nothing.
  EXPECT_EQ(source.Served(GURL("domicile://shell/?kind=a#settings")), shell);

  source.Set(base::FilePath("/home/someone/desktop/dist"), "desktop.js",
             ShellFiles::kDirectory, {},
             wire::ShellPackage{
                 .permissions = std::vector<wire::Permission>{},
                 .spec = "harbor"});
  const GURL harbor = source.Served(shell);
  EXPECT_NE(harbor.host(), shell.host());
  EXPECT_EQ(harbor.host(), source.Host());
  EXPECT_EQ(harbor.query(), "kind=a");

  source.Set(base::FilePath("/opt/domicile/shell"), "shell.js",
             ShellFiles::kDirectory, {}, std::nullopt);
  EXPECT_EQ(source.Served(harbor), shell);
}

TEST(ShellSourceTest, CountsEachNewShell) {
  ShellSource source(WithShell("/opt/domicile/shell", "shell.js"));
  const uint64_t first = source.Serial();
  source.Set(base::FilePath("/opt/domicile/shell"), "shell.js",
             ShellFiles::kDirectory, {}, std::nullopt);
  EXPECT_NE(source.Serial(), first);
}

TEST(ShellSourceTest, StartsWithThePackageTheCommandLineNamed) {
  base::CommandLine command_line =
      WithShell("/opt/domicile/shell", "shell.js");
  EXPECT_EQ(ShellSource(command_line).Package(), std::nullopt);

  command_line.AppendSwitchASCII(kDomicileShellPackageSwitch, "my-shell,1");
  EXPECT_EQ(ShellSource(command_line).Package(),
            std::make_optional(wire::ShellPackage{.spec = "my-shell,1"}));

  command_line.AppendSwitchUTF8(kDomicileShellNameSwitch, "My shell");
  command_line.AppendSwitch(kDomicileShellBundledSwitch);
  EXPECT_EQ(ShellSource(command_line).Package(),
            std::make_optional(wire::ShellPackage{
                .bundled = true, .name = "My shell", .spec = "my-shell,1"}));

  // An empty list is not no list: it allows nothing.
  command_line.AppendSwitchASCII(kDomicileShellPermissionsSwitch, "");
  EXPECT_THAT(ShellSource(command_line).Package()->permissions,
              Optional(IsEmpty()));

  command_line.AppendSwitchASCII(kDomicileShellPermissionsSwitch,
                                 "sound,keep-awake");
  EXPECT_THAT(ShellSource(command_line).Package()->permissions,
              Optional(ElementsAre(wire::Permission::kSound,
                                   wire::Permission::kKeepAwake)));

  command_line.AppendSwitchASCII(kDomicileShellSitesSwitch,
                                 "https://a.example,https://b.example:8443");
  EXPECT_EQ(ShellSource(command_line).Package()->sites,
            (std::vector<wire::ListedSite>{{.site = "https://a.example"},
                                           {.site = "https://b.example:8443"}}));
}

}  // namespace
}  // namespace domicile
