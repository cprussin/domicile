// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_COMMON_SELECTOR_TEXT_H_
#define COMPONENTS_DOMICILE_COMMON_SELECTOR_TEXT_H_

#include <string_view>

#include "base/third_party/icu/icu_utf.h"

namespace domicile {

// Whether a selector of an element a page wrote may hold `character` as it is.
// The rest are written as their hex escape:
//
// - What draws nothing or changes how what is around it draws: controls,
//   separators, direction marks and other invisible formatting.
// - Braces, so a selector can stand in front of a rule's block and never end
//   or open one.
bool IsPlainInSelector(base_icu::UChar32 character);

// Whether `selector` is UTF-8 whose characters are all plain.
bool IsPlainSelector(std::string_view selector);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_COMMON_SELECTOR_TEXT_H_
