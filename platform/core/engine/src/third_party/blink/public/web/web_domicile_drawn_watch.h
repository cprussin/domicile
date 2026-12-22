// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_DRAWN_WATCH_H_
#define THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_DRAWN_WATCH_H_

#include "base/functional/callback_forward.h"
#include "third_party/blink/public/platform/web_common.h"
#include "third_party/blink/public/platform/web_private_ptr.h"

namespace blink {

class DomicileDrawnObserver;
class WebLocalFrame;

// Domicile's engine fork. Hears each time a frame's document has laid out and
// drawn, as after a scroll or a change, so what follows the page's elements
// looks again only then. See
// //components/domicile/renderer/page_element_watch.h.
//
// Watches the document `frame` has when this is made: a navigation ends it.
class BLINK_EXPORT WebDomicileDrawnWatch {
 public:
  // `drawn` runs while the page is still updating, so it must not lay the page
  // out or change it. It does not run once this is destroyed.
  WebDomicileDrawnWatch(WebLocalFrame& frame, base::RepeatingClosure drawn);
  WebDomicileDrawnWatch(const WebDomicileDrawnWatch&) = delete;
  WebDomicileDrawnWatch& operator=(const WebDomicileDrawnWatch&) = delete;
  ~WebDomicileDrawnWatch();

 private:
  WebPrivatePtrForGC<DomicileDrawnObserver> observer_;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_PUBLIC_WEB_WEB_DOMICILE_DRAWN_WATCH_H_
