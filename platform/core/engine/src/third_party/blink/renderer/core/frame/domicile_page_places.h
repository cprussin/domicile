// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_CORE_FRAME_DOMICILE_PAGE_PLACES_H_
#define THIRD_PARTY_BLINK_RENDERER_CORE_FRAME_DOMICILE_PAGE_PLACES_H_

#include "base/types/pass_key.h"
#include "components/domicile/mojom/page_places.mojom-blink.h"
#include "mojo/public/cpp/bindings/pending_associated_receiver.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "third_party/blink/renderer/core/core_export.h"
#include "third_party/blink/renderer/platform/heap/collection_support/heap_vector.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/heap/member.h"
#include "third_party/blink/renderer/platform/mojo/heap_mojo_associated_receiver.h"
#include "third_party/blink/renderer/platform/mojo/heap_mojo_wrapper_mode.h"
#include "third_party/blink/renderer/platform/supplementable.h"

namespace blink {

class DomicilePagePlace;
class LocalFrame;
class LocalFrameView;
class PaintArtifact;

// Draws a main frame's page a second time wherever the shell asks (see
// page_places.mojom). While a place is open, the page and its frames are
// painted whole, not only near its viewport.
class CORE_EXPORT DomicilePagePlaces final
    : public GarbageCollected<DomicilePagePlaces>,
      public domicile::mojom::blink::PagePlaces,
      public Supplement<LocalFrame> {
 public:
  static const char kSupplementName[];

  static void Bind(
      LocalFrame* frame,
      mojo::PendingAssociatedReceiver<domicile::mojom::blink::PagePlaces>
          receiver);

  // Whether `frame`'s page is drawn anywhere but its viewport.
  static bool AreOpen(const LocalFrame& frame);

  // Draws what `view`'s page just painted at each of its places. Call after
  // every paint, before the page's own compositor takes `artifact`.
  static void Painted(LocalFrameView& view, const PaintArtifact& artifact);

  DomicilePagePlaces(base::PassKey<DomicilePagePlaces>, LocalFrame& frame);
  DomicilePagePlaces(const DomicilePagePlaces&) = delete;
  DomicilePagePlaces& operator=(const DomicilePagePlaces&) = delete;
  ~DomicilePagePlaces() override;

  // Called by a place whose shell closed it.
  void Close(DomicilePagePlace& place);

  void Trace(Visitor* visitor) const override;

  // domicile::mojom::blink::PagePlaces:
  void Open(mojo::PendingReceiver<domicile::mojom::blink::PagePlace> place,
            mojo::PendingRemote<domicile::mojom::blink::PagePlaceHost> host)
      override;

 private:
  // Paints the page and its frames whole, or only near its viewport again.
  void RepaintElsewhere();

  HeapVector<Member<DomicilePagePlace>> places_;
  // The browser binds it again for each document it opens places in.
  HeapMojoAssociatedReceiver<domicile::mojom::blink::PagePlaces,
                             DomicilePagePlaces,
                             HeapMojoWrapperMode::kForceWithoutContextObserver>
      receiver_;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_CORE_FRAME_DOMICILE_PAGE_PLACES_H_
