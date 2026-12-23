// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <algorithm>
#include <utility>

#include "base/strings/strcat.h"

namespace domicile {

base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    const std::string& spec,
    const std::optional<std::vector<std::string>>& permissions) {
  if (!permissions.has_value()) {
    return wire::ShellPackage{.permissions = std::nullopt, .spec = spec};
  }
  std::vector<wire::Permission> listed;
  for (const std::string& name : *permissions) {
    const std::optional<wire::Permission> permission =
        wire::PermissionNamed(name);
    if (!permission.has_value()) {
      return base::unexpected(base::StrCat(
          {spec, " lists \"", name, "\", which is not a permission"}));
    }
    listed.push_back(*permission);
  }
  return wire::ShellPackage{.permissions = std::move(listed), .spec = spec};
}

std::optional<std::string> ShellRefusal(
    const std::optional<wire::ShellPackage>& package,
    wire::Permission permission) {
  if (!package.has_value() || !package->permissions.has_value() ||
      std::ranges::contains(*package->permissions, permission)) {
    return std::nullopt;
  }
  return base::StrCat({package->spec, " needs \"", wire::NameOf(permission),
                       "\" in its package.json's domicile.permissions"});
}

}  // namespace domicile
