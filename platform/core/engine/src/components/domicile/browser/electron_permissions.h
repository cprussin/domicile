// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_PERMISSIONS_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_PERMISSIONS_H_

#include <optional>
#include <string_view>

#include "third_party/blink/public/common/permissions/permission_utils.h"

namespace domicile {

// Electron's name for `type`, as a permission request handler is asked for it.
std::string_view ElectronPermissionName(blink::PermissionType type);

// The name the app's permission check handler answers `type` under (see
// ElectronPermissionCheckAnswers), or nothing for a check it isn't asked about.
std::optional<std::string_view> ElectronPermissionCheckName(
    blink::PermissionType type);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_PERMISSIONS_H_
