// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_elements.h"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>

#include "base/strings/string_util.h"
#include "components/domicile/common/selector_text.h"
#include "ui/gfx/geometry/rect_f.h"

namespace domicile {
namespace {

bool IsText(const std::string& text, uint32_t most) {
  return text.size() <= most && base::IsStringUTF8AllowingNoncharacters(text);
}

bool IsSelector(const std::string& selector) {
  return selector.size() <= mojom::kMaxPageElementSelector &&
         IsPlainSelector(selector);
}

bool IsBox(const gfx::RectF& box) {
  return std::isfinite(box.x()) && std::isfinite(box.y()) &&
         std::isfinite(box.width()) && std::isfinite(box.height()) &&
         box.width() >= 0 && box.height() >= 0;
}

bool IsElement(const mojom::PageElement& element) {
  return element.ref > 0 &&
         IsText(element.role, mojom::kMaxPageElementRole) &&
         IsText(element.name, mojom::kMaxPageElementName) &&
         IsText(element.tag, mojom::kMaxPageElementTag) && IsBox(element.box);
}

}  // namespace

bool IsAllowed(const mojom::PointedElement& pointed) {
  return IsElement(*pointed.element) &&
         pointed.ancestors.size() <= mojom::kMaxPageElementAncestors &&
         std::ranges::all_of(pointed.ancestors,
                             [](const mojom::PageElementPtr& ancestor) {
                               return IsElement(*ancestor);
                             }) &&
         pointed.selectors.size() <= mojom::kMaxPageElementSelectors &&
         std::ranges::all_of(pointed.selectors, IsSelector) &&
         IsSelector(pointed.similar);
}

bool IsAllowed(const mojom::PageOutlines& outlines) {
  return outlines.elements.size() <= mojom::kMaxOutlinedElements &&
         std::ranges::all_of(outlines.elements,
                             [](const mojom::ElementOutlinePtr& outline) {
                               return outline->ref > 0 && IsBox(outline->box);
                             }) &&
         outlines.matches.size() <= mojom::kMaxOutlinedMatches &&
         std::ranges::all_of(outlines.matches, IsBox) &&
         outlines.total >= 0 &&
         static_cast<size_t>(outlines.total) >= outlines.matches.size();
}

}  // namespace domicile
