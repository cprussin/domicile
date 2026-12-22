// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ENGINE_FLAGS_H_
#define COMPONENTS_DOMICILE_BROWSER_ENGINE_FLAGS_H_

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "components/domicile/common/command_replies.h"

namespace domicile {

// Why Settings doesn't change the Chromium flag `id`, or nullopt if it does.
//
// A flag is changed only once someone has read what it does and added it to
// this file's list: one that a new Chromium brings is locked until then. The
// rest are locked for what they would weaken, or because they are for a part
// of Chrome that Domicile doesn't have.
std::optional<command_wire::FlagUnavailable> WhyFlagIsLocked(
    std::string_view id);

// The features `list` names: the value of --enable-features or
// --disable-features, without each one's trial and parameters.
std::vector<std::string> FeaturesNamedIn(std::string_view list);

// Why `flag` can't be set to `option` with `text`, or nullopt if it can. The
// default, which weakens nothing, is allowed even for a locked flag.
std::optional<std::string> WhyFlagIsRefused(
    const command_wire::EngineFlag& flag,
    uint32_t option,
    const std::optional<std::string>& text);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ENGINE_FLAGS_H_
