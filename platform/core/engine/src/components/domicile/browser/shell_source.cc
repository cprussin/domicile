// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_source.h"

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/command_line.h"
#include "base/files/file_path.h"
#include "base/no_destructor.h"
#include "base/strings/string_split.h"
#include "base/types/expected.h"
#include "components/domicile/browser/shell_package.h"
#include "components/domicile/common/domicile_scheme.h"

namespace domicile {
namespace {

// The entries of `name`'s comma-separated value.
std::vector<std::string> ListOf(const base::CommandLine& command_line,
                                const char* name) {
  return base::SplitString(command_line.GetSwitchValueASCII(name), ",",
                           base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY);
}

std::optional<wire::ShellPackage> PackageOn(
    const base::CommandLine& command_line) {
  if (!command_line.HasSwitch(kDomicileShellPackageSwitch)) {
    return std::nullopt;
  }
  base::expected<wire::ShellPackage, std::string> package = ShellPackageListing(
      wire::ShellPackage{
          .bundled = command_line.HasSwitch(kDomicileShellBundledSwitch)
                         ? std::make_optional(true)
                         : std::nullopt,
          .name = command_line.HasSwitch(kDomicileShellNameSwitch)
                      ? std::make_optional(command_line.GetSwitchValueUTF8(
                            kDomicileShellNameSwitch))
                      : std::nullopt,
          .spec = command_line.GetSwitchValueUTF8(kDomicileShellPackageSwitch)},
      command_line.HasSwitch(kDomicileShellPermissionsSwitch)
          ? std::make_optional(
                ListOf(command_line, kDomicileShellPermissionsSwitch))
          : std::nullopt,
      ListOf(command_line, kDomicileShellSitesSwitch));
  // The launcher writes only names it knows.
  CHECK(package.has_value()) << package.error();
  return *std::move(package);
}

}  // namespace

// static
ShellSource& ShellSource::Get() {
  static base::NoDestructor<ShellSource> source(
      *base::CommandLine::ForCurrentProcess());
  return *source;
}

ShellSource::ShellSource(const base::CommandLine& command_line)
    : root_(command_line.GetSwitchValuePath(kDomicileShellRootSwitch)),
      module_(command_line.GetSwitchValueASCII(kDomicileShellModuleSwitch)),
      files_(command_line.HasSwitch(kDomicileShellDevServerSwitch)
                 ? ShellFiles::kDevServer
                 : ShellFiles::kDirectory),
      origins_(ListOf(command_line, kDomicileShellOriginsSwitch)),
      package_(PackageOn(command_line)) {}

ShellSource::~ShellSource() = default;

base::FilePath ShellSource::Root() const {
  return root_;
}

std::string ShellSource::Module() const {
  return module_;
}

ShellFiles ShellSource::Files() const {
  return files_;
}

const std::vector<std::string>& ShellSource::Origins() const {
  return origins_;
}

const std::optional<wire::ShellPackage>& ShellSource::Package() const {
  return package_;
}

std::string ShellSource::Host() const {
  return ShellHostFor(package_);
}

GURL ShellSource::Served(const GURL& address) const {
  const std::string host = Host();
  GURL::Replacements served;
  served.SetHostStr(host);
  // The same address with a `#` is a jump within the page, which loads nothing.
  served.ClearRef();
  return address.ReplaceComponents(served);
}

void ShellSource::Set(const base::FilePath& root,
                      const std::string& module,
                      ShellFiles files,
                      const std::vector<std::string>& origins,
                      const std::optional<wire::ShellPackage>& package) {
  root_ = root;
  module_ = module;
  files_ = files;
  origins_ = origins;
  package_ = package;
  ++serial_;
}

uint64_t ShellSource::Serial() const {
  return serial_;
}

}  // namespace domicile
