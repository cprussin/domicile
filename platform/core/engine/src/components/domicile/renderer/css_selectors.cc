// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/renderer/css_selectors.h"

#include <algorithm>
#include <cstdint>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/stringprintf.h"
#include "base/strings/utf_string_conversion_utils.h"
#include "base/third_party/icu/icu_utf.h"
#include "components/domicile/common/selector_text.h"

namespace domicile {
namespace {

// How many of an element's classes are tried. A page can give it thousands.
constexpr size_t kMaxClasses = 8;

constexpr base_icu::UChar32 kReplacement = 0xFFFD;

// The space ends the escape, so a hex digit after it is not read into it.
std::string Escaped(base_icu::UChar32 character) {
  return base::StringPrintf("\\%x ", static_cast<uint32_t>(character));
}

// The characters of `text`, with U+FFFD for a NUL, which CSS cannot escape,
// and for a byte that is not UTF-8.
std::vector<base_icu::UChar32> Characters(std::string_view text) {
  std::vector<base_icu::UChar32> characters;
  for (size_t i = 0; i < text.size(); ++i) {
    base_icu::UChar32 character;
    const bool read = base::ReadUnicodeCharacter(text, &i, &character);
    characters.push_back(read && character != 0 ? character : kReplacement);
  }
  return characters;
}

std::string AttributeSelector(std::string_view tag,
                              std::string_view name,
                              std::string_view value) {
  return base::StrCat({tag, "[", name, "=", CssString(value), "]"});
}

bool IsTestAttribute(std::string_view name) {
  return std::ranges::find(kTestAttributes, name) !=
         std::ranges::end(kTestAttributes);
}

// The first classes of an element as selectors, `.a`.
std::vector<std::string> ClassSelectors(const SelectorTraits& traits) {
  std::vector<std::string> selectors;
  for (const std::string& name : traits.classes) {
    if (selectors.size() == kMaxClasses) {
      break;
    }
    selectors.push_back(base::StrCat({".", CssIdentifier(name)}));
  }
  return selectors;
}

}  // namespace

std::string CssIdentifier(std::string_view text) {
  const std::vector<base_icu::UChar32> characters = Characters(text);
  if (characters.size() == 1 && characters[0] == '-') {
    return "\\-";
  }
  std::string identifier;
  for (size_t i = 0; i < characters.size(); ++i) {
    const base_icu::UChar32 character = characters[i];
    const bool starts = i == 0 || (i == 1 && characters[0] == '-');
    if (!IsPlainInSelector(character) ||
        (starts && base::IsAsciiDigit(character))) {
      identifier += Escaped(character);
    } else if (character < 0x80 && !base::IsAsciiAlphaNumeric(character) &&
               character != '-' && character != '_') {
      identifier += '\\';
      identifier += static_cast<char>(character);
    } else {
      base::WriteUnicodeCharacter(character, &identifier);
    }
  }
  return identifier;
}

std::string CssString(std::string_view text) {
  std::string quoted = "\"";
  for (const base_icu::UChar32 character : Characters(text)) {
    if (!IsPlainInSelector(character)) {
      quoted += Escaped(character);
    } else {
      if (character == '"' || character == '\\') {
        quoted += '\\';
      }
      base::WriteUnicodeCharacter(character, &quoted);
    }
  }
  quoted += '"';
  return quoted;
}

std::string CssTag(std::string_view tag) {
  const bool plain =
      !tag.empty() && base::IsAsciiLower(tag[0]) &&
      std::ranges::all_of(tag, [](char character) {
        return base::IsAsciiLower(character) || base::IsAsciiDigit(character) ||
               character == '-';
      });
  return plain ? std::string(tag) : "*";
}

std::vector<std::string> SelectorCandidates(const SelectorTraits& traits) {
  const std::string tag = CssTag(traits.tag);
  std::vector<std::string> candidates;
  if (!traits.id.empty()) {
    candidates.push_back(base::StrCat({"#", CssIdentifier(traits.id)}));
  }
  for (const auto& [name, value] : traits.attributes) {
    candidates.push_back(
        AttributeSelector(IsTestAttribute(name) ? "" : tag, name, value));
  }
  const std::vector<std::string> classes = ClassSelectors(traits);
  for (const std::string& name : classes) {
    candidates.push_back(tag + name);
  }
  if (classes.size() > 1) {
    candidates.push_back(tag + base::StrCat(classes));
  }
  return candidates;
}

std::vector<std::string> SimilarCandidates(const SelectorTraits& traits) {
  const std::string tag = CssTag(traits.tag);
  std::vector<std::string> candidates;
  for (const auto& [name, value] : traits.attributes) {
    if (IsTestAttribute(name)) {
      candidates.push_back(AttributeSelector("", name, value));
    }
  }
  const std::vector<std::string> classes = ClassSelectors(traits);
  if (classes.size() > 1) {
    candidates.push_back(tag + base::StrCat(classes));
  }
  for (const std::string& name : classes) {
    candidates.push_back(tag + name);
  }
  return candidates;
}

std::string SelectorPath(std::string_view anchor,
                         base::span<const SelectorStep> steps) {
  std::string path(anchor);
  for (const SelectorStep& step : steps) {
    base::StrAppend(&path, {" > ", CssTag(step.tag), ":nth-child(",
                            base::NumberToString(step.place), ")"});
  }
  return path;
}

}  // namespace domicile
