// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/core/html/domicile/domicile_pick_event.h"

#include <utility>

#include "third_party/blink/renderer/bindings/core/v8/v8_domicile_pointed_element.h"
#include "third_party/blink/renderer/core/event_interface_names.h"
#include "third_party/blink/renderer/core/html/domicile/domicile_page_elements.h"

namespace blink {

// Bubbles like the element's other events. Not cancelable: the page never saw
// the press, so there is nothing to prevent.
DomicilePickEvent::DomicilePickEvent(
    const AtomicString& type,
    domicile::mojom::blink::PointedElementPtr element)
    : Event(type, Bubbles::kYes, Cancelable::kNo),
      element_(std::move(element)) {}

DomicilePickEvent::~DomicilePickEvent() = default;

DomicilePointedElement* DomicilePickEvent::element() const {
  return PointedElementFrom(*element_);
}

const AtomicString& DomicilePickEvent::InterfaceName() const {
  return event_interface_names::kDomicilePickEvent;
}

void DomicilePickEvent::Trace(Visitor* visitor) const {
  Event::Trace(visitor);
}

}  // namespace blink
