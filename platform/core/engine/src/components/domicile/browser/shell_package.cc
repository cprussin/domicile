// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shell_package.h"

#include <algorithm>
#include <utility>

#include "base/strings/strcat.h"
#include "components/domicile/browser/app_roots.h"
#include "components/domicile/common/domicile_scheme.h"

namespace domicile {
namespace {

// Whether listing `permission` is enough: `Permission::is_everyday` in
// platform/core/protocol/src/permission.rs. The two are held to agree by
// tests/test-the-engine-and-the-compositor-ask-for-the-same-permissions.sh.
bool IsEveryday(wire::Permission permission) {
  switch (permission) {
    case wire::Permission::kBattery:
    case wire::Permission::kBrightness:
    case wire::Permission::kSound:
    case wire::Permission::kBluetooth:
    case wire::Permission::kNetwork:
    case wire::Permission::kApps:
    case wire::Permission::kCasting:
    case wire::Permission::kKeepAwake:
    case wire::Permission::kNotify:
    case wire::Permission::kMenus:
    case wire::Permission::kIconTheme:
    case wire::Permission::kMedia:
    case wire::Permission::kHardware:
    case wire::Permission::kDisplays:
    case wire::Permission::kLinks:
    case wire::Permission::kSearchFiles:
    case wire::Permission::kBrowser:
    case wire::Permission::kExtensions:
    case wire::Permission::kDownloads:
      return true;
    case wire::Permission::kCommands:
    case wire::Permission::kWebPages:
    case wire::Permission::kClipboardHistory:
    case wire::Permission::kNotificationCenter:
    case wire::Permission::kAppRequests:
    case wire::Permission::kAgents:
    case wire::Permission::kAssistant:
    case wire::Permission::kScreen:
    case wire::Permission::kScreenKeyboard:
    case wire::Permission::kDictation:
    case wire::Permission::kFillLogins:
    case wire::Permission::kReadPages:
    case wire::Permission::kSignedInPages:
    case wire::Permission::kPlainKeys:
    case wire::Permission::kFiles:
    case wire::Permission::kPrograms:
    case wire::Permission::kDbus:
      return false;
  }
}

bool Holds(const AllowedPermissions& permissions, wire::Permission permission) {
  return !permissions.has_value() ||
         std::ranges::contains(*permissions, permission);
}

}  // namespace

base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    wire::ShellPackage package,
    const std::optional<std::vector<std::string>>& permissions) {
  if (!permissions.has_value()) {
    package.permissions = std::nullopt;
    return package;
  }
  std::vector<wire::Permission> listed;
  for (const std::string& name : *permissions) {
    const std::optional<wire::Permission> permission =
        wire::PermissionNamed(name);
    if (!permission.has_value()) {
      return base::unexpected(base::StrCat(
          {package.spec, " lists \"", name, "\", which is not a permission"}));
    }
    listed.push_back(*permission);
  }
  package.permissions = std::move(listed);
  return package;
}

AllowedPermissions AllowedUnasked(
    const std::optional<wire::ShellPackage>& package) {
  if (!package.has_value() || !package->permissions.has_value()) {
    return std::nullopt;
  }
  AllowedPermissions allowed = package->permissions;
  // The user is never asked about a shell that came with Domicile.
  if (!package->bundled.value_or(false)) {
    std::erase_if(*allowed, [](wire::Permission permission) {
      return !IsEveryday(permission);
    });
  }
  return allowed;
}

std::string ShellHostFor(const std::optional<wire::ShellPackage>& package) {
  const bool limited = package.has_value() &&
                       package->permissions.has_value() &&
                       !package->bundled.value_or(false);
  return limited ? base::StrCat({kDomicileShellHostPrefix,
                                 HostIdOf(package->spec)})
                 : std::string(kDomicileShellHost);
}

std::optional<std::string> ShellRefusal(
    const std::optional<wire::ShellPackage>& package,
    const AllowedPermissions& allowed,
    wire::Permission permission) {
  if (!package.has_value()) {
    return std::nullopt;
  }
  if (!Holds(package->permissions, permission)) {
    return base::StrCat({package->spec, " needs \"", wire::NameOf(permission),
                         "\" in its package.json's domicile.permissions"});
  }
  if (!Holds(allowed, permission)) {
    return base::StrCat(
        {package->spec, " has not been allowed \"", wire::NameOf(permission),
         "\" by the user; domicile.permissions.ask() asks them"});
  }
  return std::nullopt;
}

}  // namespace domicile
