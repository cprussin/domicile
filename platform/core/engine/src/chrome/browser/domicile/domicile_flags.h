// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef CHROME_BROWSER_DOMICILE_DOMICILE_FLAGS_H_
#define CHROME_BROWSER_DOMICILE_DOMICILE_FLAGS_H_

#include <cstdint>
#include <optional>
#include <string>

#include "base/types/expected.h"
#include "components/domicile/common/command_replies.h"

namespace domicile {

// Chromium's flags for the Settings app, over what chrome://flags is built
// on. They are kept in Local State, as Chrome's are, which the engine reads
// as it starts, so a change waits for its next start. Which of them can be
// changed is in //components/domicile/browser/engine_flags.h.

// Notes the flags the engine started with. Call once, before any changes.
void NoteRunningEngineFlags();

// Every flag, what it is set to and what the engine runs with.
command_wire::EngineFlags ListEngineFlags();

// Sets `flag` to its option at index `option`, with `text` if it takes some.
base::expected<void, std::string> SetEngineFlag(
    const std::string& flag,
    uint32_t option,
    const std::optional<std::string>& text);

// Puts every flag back to its default.
void ResetEngineFlags();

}  // namespace domicile

#endif  // CHROME_BROWSER_DOMICILE_DOMICILE_FLAGS_H_
