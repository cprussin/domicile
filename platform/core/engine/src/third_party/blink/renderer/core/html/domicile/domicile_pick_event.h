// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PICK_EVENT_H_
#define THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PICK_EVENT_H_

#include "components/domicile/mojom/page_elements.mojom-blink.h"
#include "third_party/blink/renderer/core/core_export.h"
#include "third_party/blink/renderer/core/dom/events/event.h"
#include "third_party/blink/renderer/platform/wtf/text/atomic_string.h"

namespace blink {

class DomicilePointedElement;

// An element picked in the page inside a <webview>.
class CORE_EXPORT DomicilePickEvent final : public Event {
  DEFINE_WRAPPERTYPEINFO();

 public:
  DomicilePickEvent(const AtomicString& type,
                    domicile::mojom::blink::PointedElementPtr element);
  ~DomicilePickEvent() override;

  DomicilePointedElement* element() const;

  const AtomicString& InterfaceName() const override;

  void Trace(Visitor*) const override;

 private:
  const domicile::mojom::blink::PointedElementPtr element_;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_CORE_HTML_DOMICILE_DOMICILE_PICK_EVENT_H_
