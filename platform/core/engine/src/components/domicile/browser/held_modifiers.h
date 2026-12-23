// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_HELD_MODIFIERS_H_
#define COMPONENTS_DOMICILE_BROWSER_HELD_MODIFIERS_H_

#include "components/domicile/browser/shortcut_registry.h"

namespace input {
struct NativeWebKeyboardEvent;
}  // namespace input

namespace domicile {

// The modifiers held once the key of `event` went down or came up.
Modifiers HeldModifiers(const input::NativeWebKeyboardEvent& event);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_HELD_MODIFIERS_H_
