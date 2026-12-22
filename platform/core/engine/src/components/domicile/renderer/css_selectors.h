// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_CSS_SELECTORS_H_
#define COMPONENTS_DOMICILE_RENDERER_CSS_SELECTORS_H_

#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"

namespace domicile {

// CSS selectors for an element a page wrote. Everything in one is the page's
// words, so each is escaped: a selector is one line, holds no control or
// invisible formatting character, and ends where it is meant to.

// `text` as a CSS identifier, as the web's CSS.escape() writes one.
std::string CssIdentifier(std::string_view text);

// `text` as a quoted CSS string.
std::string CssString(std::string_view text);

// The type selector for `tag`, or `*` for a tag a plain one cannot name in
// every document, such as an SVG element's mixed-case or prefixed one.
std::string CssTag(std::string_view tag);

// The attributes a site gives its elements for its own tests to find, which
// outlive a redesign.
inline constexpr std::string_view kTestAttributes[] = {
    "data-testid", "data-test-id", "data-test", "data-cy", "data-qa"};

// What an element can be selected by.
struct SelectorTraits {
  std::string tag;
  std::string id;
  // Of kTestAttributes, `name` and `aria-label`, those it has, by name.
  std::vector<std::pair<std::string, std::string>> attributes;
  std::vector<std::string> classes;
};

// Selectors that may match the element alone, the steadiest first.
std::vector<std::string> SelectorCandidates(const SelectorTraits& traits);

// Selectors that may match the element and others like it, the closest first.
std::vector<std::string> SimilarCandidates(const SelectorTraits& traits);

// One step down a path: the `place`th child, from 1, a `tag`.
struct SelectorStep {
  std::string tag;
  int place;
};

// The selector for what `steps` lead to from the element `anchor` selects.
std::string SelectorPath(std::string_view anchor,
                         base::span<const SelectorStep> steps);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_CSS_SELECTORS_H_
