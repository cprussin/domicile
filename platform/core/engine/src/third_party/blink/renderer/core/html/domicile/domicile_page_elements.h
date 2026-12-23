// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PAGE_ELEMENTS_H_
#define THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PAGE_ELEMENTS_H_

#include <cstdint>
#include <optional>

#include "components/domicile/mojom/page_elements.mojom-blink.h"
#include "third_party/blink/renderer/bindings/core/v8/idl_types.h"
#include "third_party/blink/renderer/core/core_export.h"
#include "third_party/blink/renderer/platform/wtf/text/wtf_string.h"

namespace blink {

class DomicilePageOutlines;
class DomicilePointedElement;
template <typename IDLType>
class ScriptPromiseResolver;

// What the browser found in a <webview>'s page, as the dictionaries a shell
// reads.
CORE_EXPORT DomicilePointedElement* PointedElementFrom(
    const domicile::mojom::blink::PointedElement& pointed);
DomicilePageOutlines* PageOutlinesFrom(
    const domicile::mojom::blink::PageOutlines& outlines);

// The element id a shell's `ref` names, or nothing for one no element has.
std::optional<int32_t> ElementRefFrom(const String& ref);

// Settles a read of one element: null for no such element, and an
// InvalidStateError when the page did not answer.
CORE_EXPORT void SettlePointedElement(
    ScriptPromiseResolver<IDLNullable<DomicilePointedElement>>* resolver,
    bool answered,
    domicile::mojom::blink::PointedElementPtr element);

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PAGE_ELEMENTS_H_
