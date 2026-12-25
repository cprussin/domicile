// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_
#define COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_

#include <optional>
#include <string>
#include <vector>

#include "base/types/expected.h"
#include "components/domicile/common/written_lines.h"

namespace domicile {

// `package`, whose package.json lists `permissions`, or which name of theirs is
// no permission. nullopt when it has no list, which allows everything; an empty
// one allows nothing. See docs/SHELL-PERMISSIONS.md.
base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    wire::ShellPackage package,
    const std::optional<std::vector<std::string>>& permissions);

// What a shell may use, or nullopt for everything: the compositor's
// `shell_permissions`.
using AllowedPermissions = std::optional<std::vector<wire::Permission>>;

// What `package` may use before the compositor says what the user allowed:
// what needs no answer of theirs.
AllowedPermissions AllowedUnasked(
    const std::optional<wire::ShellPackage>& package);

// The host `package` is served from: `shell` for one that may do everything or
// came with Domicile, and its own for any other. Its origin is what keeps its
// storage from theirs. The package's spec names it, so an update keeps it.
std::string ShellHostFor(const std::optional<wire::ShellPackage>& package);

// Why `package`, which may use `allowed`, may not do what `permission` allows,
// or nullopt when it may.
std::optional<std::string> ShellRefusal(
    const std::optional<wire::ShellPackage>& package,
    const AllowedPermissions& allowed,
    wire::Permission permission);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_
