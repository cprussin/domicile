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

// The package at `spec`, whose package.json lists `permissions`, or which name
// of theirs is no permission. nullopt when it has no list, which allows
// everything; an empty one allows nothing. See docs/SHELL-PERMISSIONS.md.
base::expected<wire::ShellPackage, std::string> ShellPackageListing(
    const std::string& spec,
    const std::optional<std::vector<std::string>>& permissions);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SHELL_PACKAGE_H_
