// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/common/selector_text.h"

#include <cstddef>
#include <string_view>

#include "base/strings/utf_string_conversion_utils.h"
#include "base/third_party/icu/icu_utf.h"

namespace domicile {

bool IsPlainInSelector(base_icu::UChar32 character) {
  return !(character < 0x20 || (character >= 0x7F && character <= 0x9F) ||
           character == '{' || character == '}' || character == 0xAD ||
           character == 0x61C || character == 0x180E ||
           (character >= 0x200B && character <= 0x200F) ||
           (character >= 0x2028 && character <= 0x202E) ||
           (character >= 0x2060 && character <= 0x206F) ||
           character == 0xFEFF ||
           (character >= 0xFFF9 && character <= 0xFFFB) ||
           (character >= 0xE0000 && character <= 0xE0FFF));
}

bool IsPlainSelector(std::string_view selector) {
  for (size_t i = 0; i < selector.size(); ++i) {
    base_icu::UChar32 character;
    if (!base::ReadUnicodeCharacter(selector, &i, &character) ||
        !IsPlainInSelector(character)) {
      return false;
    }
  }
  return true;
}

}  // namespace domicile
