// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/core/frame/domicile_page_places.h"

#include <memory>
#include <utility>

#include "cc/trees/scroll_source_type.h"
#include "components/viz/common/surfaces/local_surface_id.h"
#include "third_party/blink/public/platform/task_type.h"
#include "third_party/blink/renderer/core/frame/local_dom_window.h"
#include "third_party/blink/renderer/core/frame/local_frame.h"
#include "third_party/blink/renderer/core/frame/local_frame_view.h"
#include "third_party/blink/renderer/core/layout/layout_view.h"
#include "third_party/blink/renderer/core/page/chrome_client.h"
#include "third_party/blink/renderer/core/page/page.h"
#include "third_party/blink/renderer/core/paint/paint_layer.h"
#include "third_party/blink/renderer/core/paint/paint_layer_scrollable_area.h"
#include "third_party/blink/renderer/core/scroll/scrollable_area.h"
#include "third_party/blink/renderer/platform/graphics/compositing/domicile_place_layers.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_artifact.h"
#include "third_party/blink/renderer/platform/heap/prefinalizer.h"
#include "third_party/blink/renderer/platform/mojo/heap_mojo_receiver.h"
#include "third_party/blink/renderer/platform/mojo/heap_mojo_remote.h"
#include "third_party/blink/renderer/platform/widget/compositing/domicile_place_compositor.h"
#include "third_party/blink/renderer/platform/wtf/functional.h"
#include "ui/display/screen_info.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace blink {

// One place: its layers, their compositor, and its pipes.
class DomicilePagePlace final
    : public GarbageCollected<DomicilePagePlace>,
      public domicile::mojom::blink::PagePlace {
  USING_PRE_FINALIZER(DomicilePagePlace, Dispose);

 public:
  DomicilePagePlace(
      DomicilePagePlaces& places,
      LocalFrame& frame,
      mojo::PendingReceiver<domicile::mojom::blink::PagePlace> receiver,
      mojo::PendingRemote<domicile::mojom::blink::PagePlaceHost> host)
      : places_(places),
        layers_(MakeGarbageCollected<DomicilePlaceLayers>()),
        receiver_(this, frame.DomWindow()),
        host_(frame.DomWindow()) {
    scoped_refptr<base::SingleThreadTaskRunner> task_runner =
        frame.GetTaskRunner(TaskType::kInternalDefault);
    receiver_.Bind(std::move(receiver), task_runner);
    receiver_.set_disconnect_handler(blink::BindOnce(
        &DomicilePagePlace::Closed, WrapWeakPersistent(this)));
    host_.Bind(std::move(host), task_runner);

    const display::ScreenInfo& screen =
        frame.GetPage()->GetChromeClient().GetScreenInfo(frame);
    compositor_ = std::make_unique<DomicilePlaceCompositor>(
        layers_->Root(), screen.rect.size(), screen.device_scale_factor,
        frame.DomWindow()->GetAgentGroupSchedulerCompositorTaskRunner(),
        blink::BindRepeating(&DomicilePagePlace::Connect,
                             WrapWeakPersistent(this)));
    if (const ScrollableArea* scroller = PageScroller()) {
      GoTo(scroller->ScrollPosition());
    }
  }
  DomicilePagePlace(const DomicilePagePlace&) = delete;
  DomicilePagePlace& operator=(const DomicilePagePlace&) = delete;

  // Stops the compositor while the drawings its layers ask are alive.
  void Dispose() { compositor_.reset(); }

  void Painted(LocalFrameView& view, const PaintArtifact& artifact) {
    const LayoutView& layout_view = *view.GetLayoutView();
    const FragmentData& fragment = layout_view.FirstFragment();
    // Zoomed, the same part of the page is elsewhere. Before `Update`,
    // which takes the page's new size.
    if (Zoom() != zoom_) {
      GoTo(gfx::ScalePoint(layers_->PlaceInPage(), Zoom() / zoom_));
    }
    layers_->Update(artifact, fragment.LocalBorderBoxProperties().Unalias(),
                    fragment.ContentsProperties().Unalias(),
                    layout_view.GetScrollableArea()
                        ->VisibleContentRect(kExcludeScrollbars)
                        .size());
    compositor_->SetBackgroundColor(
        view.DocumentBackgroundColor().toSkColor4f());
  }

  // domicile::mojom::blink::PagePlace:
  void Embedded(const viz::LocalSurfaceId& local_surface_id,
                const gfx::Size& size) override {
    layers_->SetSurfaceSize(size);
    compositor_->SetSurface(local_surface_id, size);
  }

  void ScrollBy(const gfx::Vector2dF& by) override {
    GoTo(layers_->PlaceInPage() + gfx::ScaleVector2d(by, Zoom()));
  }

  void Swap() override {
    ScrollableArea* scroller = PageScroller();
    if (!scroller) {
      return;
    }
    const gfx::PointF page = scroller->ScrollPosition();
    // As a script's scrollTo(), so the page hears it.
    scroller->SetScrollOffset(
        scroller->ScrollPositionToOffset(layers_->PlaceInPage()),
        mojom::blink::ScrollType::kProgrammatic,
        cc::ScrollSourceType::kAbsoluteScroll,
        mojom::blink::ScrollBehavior::kInstant);
    GoTo(page);
  }

  void Trace(Visitor* visitor) const {
    visitor->Trace(places_);
    visitor->Trace(layers_);
    visitor->Trace(receiver_);
    visitor->Trace(host_);
  }

 private:
  // Null while the frame loads another document.
  ScrollableArea* PageScroller() const {
    LocalFrameView* view = places_->GetSupplementable()->View();
    return view ? view->LayoutViewport() : nullptr;
  }

  // The page's own pixels in a CSS one.
  float Zoom() const {
    return places_->GetSupplementable()->LayoutZoomFactor();
  }

  // To `place`, in the page's pixels.
  void GoTo(const gfx::PointF& place) {
    zoom_ = Zoom();
    layers_->SetPlace(place);
  }

  void Connect(
      mojo::PendingReceiver<viz::mojom::blink::CompositorFrameSink> sink,
      mojo::PendingRemote<viz::mojom::blink::CompositorFrameSinkClient>
          client) {
    host_->Connect(std::move(sink), std::move(client));
  }

  void Closed() {
    Dispose();
    places_->Close(*this);
  }

  const Member<DomicilePagePlaces> places_;
  const Member<DomicilePlaceLayers> layers_;
  // The Zoom() its place was set at.
  float zoom_ = 1.f;
  HeapMojoReceiver<domicile::mojom::blink::PagePlace,
                   DomicilePagePlace,
                   HeapMojoWrapperMode::kForceWithoutContextObserver>
      receiver_;
  HeapMojoRemote<domicile::mojom::blink::PagePlaceHost,
                 HeapMojoWrapperMode::kForceWithoutContextObserver>
      host_;
  // Null once closed.
  std::unique_ptr<DomicilePlaceCompositor> compositor_;
};

// static
const char DomicilePagePlaces::kSupplementName[] = "DomicilePagePlaces";

// static
void DomicilePagePlaces::Bind(
    LocalFrame* frame,
    mojo::PendingAssociatedReceiver<domicile::mojom::blink::PagePlaces>
        receiver) {
  if (!frame) {
    return;
  }
  auto* places = Supplement<LocalFrame>::From<DomicilePagePlaces>(*frame);
  if (!places) {
    places = MakeGarbageCollected<DomicilePagePlaces>(
        base::PassKey<DomicilePagePlaces>(), *frame);
    ProvideTo(*frame, places);
  }
  places->receiver_.reset();
  places->receiver_.Bind(std::move(receiver),
                         frame->GetTaskRunner(TaskType::kInternalDefault));
}

// static
bool DomicilePagePlaces::AreOpen(const LocalFrame& frame) {
  const auto* places = Supplement<LocalFrame>::From<DomicilePagePlaces>(frame);
  return places && !places->places_.empty();
}

// static
void DomicilePagePlaces::Painted(LocalFrameView& view,
                                 const PaintArtifact& artifact) {
  if (!AreOpen(view.GetFrame())) {
    return;
  }
  for (DomicilePagePlace* place :
       Supplement<LocalFrame>::From<DomicilePagePlaces>(view.GetFrame())
           ->places_) {
    place->Painted(view, artifact);
  }
}

DomicilePagePlaces::DomicilePagePlaces(base::PassKey<DomicilePagePlaces>,
                                       LocalFrame& frame)
    : Supplement<LocalFrame>(frame), receiver_(this, frame.DomWindow()) {}

DomicilePagePlaces::~DomicilePagePlaces() = default;

void DomicilePagePlaces::Open(
    mojo::PendingReceiver<domicile::mojom::blink::PagePlace> place,
    mojo::PendingRemote<domicile::mojom::blink::PagePlaceHost> host) {
  places_.push_back(MakeGarbageCollected<DomicilePagePlace>(
      *this, *GetSupplementable(), std::move(place), std::move(host)));
  RepaintElsewhere();
}

void DomicilePagePlaces::Close(DomicilePagePlace& place) {
  const wtf_size_t index = places_.Find(&place);
  CHECK_NE(index, kNotFound);
  places_.EraseAt(index);
  RepaintElsewhere();
}

void DomicilePagePlaces::RepaintElsewhere() {
  LocalFrameView* view = GetSupplementable()->View();
  // None while the frame loads another document, which paints anyway.
  if (!view || !view->GetLayoutView()) {
    return;
  }
  view->GetLayoutView()->Layer()->SetNeedsCullRectUpdate();
  // Frames out of the page's viewport draw only while a place may show them.
  view->SetIntersectionObservationState(LocalFrameView::kDesired);
  view->ScheduleAnimation();
}

void DomicilePagePlaces::Trace(Visitor* visitor) const {
  visitor->Trace(places_);
  visitor->Trace(receiver_);
  Supplement<LocalFrame>::Trace(visitor);
}

}  // namespace blink
