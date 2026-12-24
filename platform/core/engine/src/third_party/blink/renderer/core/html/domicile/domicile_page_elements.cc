// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/core/html/domicile/domicile_page_elements.h"

#include <cstdint>
#include <optional>

#include "third_party/blink/renderer/bindings/core/v8/script_promise_resolver.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_domicile_element_outline.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_domicile_page_element.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_domicile_page_outlines.h"
#include "third_party/blink/renderer/bindings/core/v8/v8_domicile_pointed_element.h"
#include "third_party/blink/renderer/core/geometry/dom_rect_read_only.h"
#include "third_party/blink/renderer/platform/bindings/exception_code.h"
#include "third_party/blink/renderer/platform/heap/collection_support/heap_vector.h"
#include "third_party/blink/renderer/platform/heap/member.h"
#include "third_party/blink/renderer/platform/wtf/text/string_to_number.h"

namespace blink {
namespace {

void Fill(DomicilePageElement& into,
          const domicile::mojom::blink::PageElement& element) {
  into.setRef(String::Number(element.ref));
  into.setRole(element.role);
  into.setName(element.name);
  into.setTag(element.tag);
  into.setBox(DOMRectReadOnly::FromRectF(element.box));
}

}  // namespace

DomicilePointedElement* PointedElementFrom(
    const domicile::mojom::blink::PointedElement& pointed) {
  auto* element = DomicilePointedElement::Create();
  Fill(*element, *pointed.element);
  HeapVector<Member<DomicilePageElement>> ancestors;
  for (const auto& around : pointed.ancestors) {
    auto* ancestor = DomicilePageElement::Create();
    Fill(*ancestor, *around);
    ancestors.push_back(ancestor);
  }
  element->setAncestors(ancestors);
  element->setSelectors(pointed.selectors);
  element->setSimilar(pointed.similar);
  return element;
}

DomicilePageOutlines* PageOutlinesFrom(
    const domicile::mojom::blink::PageOutlines& outlines) {
  HeapVector<Member<DomicileElementOutline>> elements;
  for (const auto& found : outlines.elements) {
    auto* outline = DomicileElementOutline::Create();
    outline->setRef(String::Number(found->ref));
    outline->setBox(DOMRectReadOnly::FromRectF(found->box));
    elements.push_back(outline);
  }
  HeapVector<Member<DOMRectReadOnly>> matches;
  for (const gfx::RectF& box : outlines.matches) {
    matches.push_back(DOMRectReadOnly::FromRectF(box));
  }
  auto* answer = DomicilePageOutlines::Create();
  answer->setElements(elements);
  answer->setMatches(matches);
  answer->setTotal(outlines.total);
  return answer;
}

std::optional<int32_t> ElementRefFrom(const String& ref) {
  const std::optional<int32_t> id = StringToIntStrict(ref);
  return id && *id > 0 ? id : std::nullopt;
}

void SettlePointedElement(
    ScriptPromiseResolver<IDLNullable<DomicilePointedElement>>* resolver,
    bool answered,
    domicile::mojom::blink::PointedElementPtr element) {
  if (!answered) {
    resolver->RejectWithDOMException(
        DOMExceptionCode::kInvalidStateError,
        "The page is gone, or went before it answered.");
    return;
  }
  resolver->Resolve(element ? PointedElementFrom(*element) : nullptr);
}

}  // namespace blink
