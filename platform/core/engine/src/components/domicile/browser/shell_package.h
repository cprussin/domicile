// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_

#include <optional>
#include <string>
#include <vector>

#include "base/types/expected.h"
#include "components/domicile/common/written_lines.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {

// `package`, whose package.json lists `permissions` and `sites`, or why not:
// which of theirs is no permission, or no site. nullopt when it has no
// list, which allows everything; an empty one allows nothing but what `sites`
// does. See docs/SHELL-PERMISSIONS.md.
base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    wire::ShellPackage package,
    const std::optional<std::vector<std::string>>& permissions,
    const std::vector<std::string>& sites = {});

// What a shell may use: everything when `allowed` is nullopt, else that and
// kSignedInPages on each of `sites`.
using AllowedPermissions = wire::HostLineShellPermissions;

// A use of `permission`: on `site`, or wherever it applies. A package can list
// kSignedInPages for one site, or for all, which one with no site needs.
struct PermissionUse {
  // NOLINTNEXTLINE(google-explicit-constructor)
  PermissionUse(wire::Permission permission);
  PermissionUse(wire::Permission permission, url::Origin site);
  PermissionUse(const PermissionUse&);
  PermissionUse& operator=(const PermissionUse&);
  ~PermissionUse();

  wire::Permission permission;
  std::optional<url::Origin> site;
  // Whether the page is at an address with no origin to go by, as one on an
  // Electron app's own scheme can be. `site` is then opaque, and may count as
  // coming from the website that sent the page there.
  bool has_no_site = false;
};

// Reading the frame at `url`, of `origin`, and clicking in it.
PermissionUse ReadingFrame(const GURL& url,
                           const url::Origin& origin,
                           bool is_main_frame);

// What `package` may use before the compositor says what the user allowed:
// what needs no answer of theirs.
AllowedPermissions AllowedUnasked(
    const std::optional<wire::ShellPackage>& package);

// The host `package` is served from: `shell` for one that may do everything or
// came with Domicile, and its own for any other. Its origin is what keeps its
// storage from theirs. The package's spec names it, so an update keeps it.
std::string ShellHostFor(const std::optional<wire::ShellPackage>& package);

// Why `package`, which may use `allowed`, may not do what `use` needs, or
// nullopt when it may.
std::optional<std::string> ShellRefusal(
    const std::optional<wire::ShellPackage>& package,
    const AllowedPermissions& allowed,
    const PermissionUse& use);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_
