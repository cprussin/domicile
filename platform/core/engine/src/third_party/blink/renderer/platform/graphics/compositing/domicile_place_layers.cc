// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/platform/graphics/compositing/domicile_place_layers.h"

#include <algorithm>
#include <cmath>
#include <optional>
#include <utility>

#include "base/check.h"
#include "cc/layers/content_layer_client.h"
#include "cc/layers/deadline_policy.h"
#include "cc/layers/picture_layer.h"
#include "cc/layers/surface_layer.h"
#include "cc/paint/display_item_list.h"
#include "third_party/blink/renderer/platform/graphics/compositing/chunk_to_layer_mapper.h"
#include "third_party/blink/renderer/platform/graphics/compositing/paint_chunks_to_cc_layer.h"
#include "third_party/blink/renderer/platform/graphics/paint/effect_paint_property_node.h"
#include "third_party/blink/renderer/platform/graphics/paint/foreign_layer_display_item.h"
#include "third_party/blink/renderer/platform/graphics/paint/geometry_mapper.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_artifact.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_chunk_subset.h"
#include "third_party/blink/renderer/platform/graphics/paint/raster_invalidator.h"
#include "third_party/blink/renderer/platform/graphics/paint/scroll_paint_property_node.h"
#include "third_party/blink/renderer/platform/graphics/paint/scrollbar_display_item.h"
#include "third_party/blink/renderer/platform/wtf/vector.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/gfx/geometry/transform.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace blink {

namespace {

// Neighboring chunks one layer draws.
struct Run : GarbageCollected<Run> {
  Run(const PropertyTreeState& state,
      bool scrolls,
      const PaintChunkSubset& chunks,
      bool shows_surface)
      : state(state),
        scrolls(scrolls),
        chunks(chunks),
        shows_surface(shows_surface) {}

  void Trace(Visitor* visitor) const {
    visitor->Trace(state);
    visitor->Trace(chunks);
  }

  // The space the layer draws in.
  const TraceablePropertyTreeState state;
  const bool scrolls;
  PaintChunkSubset chunks;
  // Whether it is one chunk, which shows a surface.
  const bool shows_surface;
};

const ForeignLayerDisplayItem* ForeignLayerIn(const PaintArtifact& artifact,
                                              wtf_size_t chunk) {
  // A foreign layer has a chunk of its own.
  const DisplayItemRange items = artifact.DisplayItemsInChunk(chunk);
  return items.size() == 1
             ? DynamicTo<ForeignLayerDisplayItem>(*items.begin())
             : nullptr;
}

bool IsScrollbarOf(const PaintArtifact& artifact,
                   wtf_size_t chunk,
                   const TransformPaintPropertyNode& scroll_translation) {
  const DisplayItemRange items = artifact.DisplayItemsInChunk(chunk);
  if (items.size() != 1) {
    return false;
  }
  const auto* scrollbar = DynamicTo<ScrollbarDisplayItem>(*items.begin());
  return scrollbar && scrollbar->ScrollTranslation() == &scroll_translation;
}

// The space to draw `chunk` in: `viewport`'s or `contents`', less a clip or an
// effect the chunk isn't in. Nothing for a chunk outside the page.
std::optional<PropertyTreeState> SpaceOf(const PropertyTreeState& chunk,
                                         const PropertyTreeState& viewport,
                                         const PropertyTreeState& contents) {
  const TransformPaintPropertyNode* transform = nullptr;
  if (contents.Transform().IsAncestorOf(chunk.Transform())) {
    transform = &contents.Transform();
  } else if (viewport.Transform().IsAncestorOf(chunk.Transform())) {
    transform = &viewport.Transform();
  } else {
    return std::nullopt;
  }
  return PropertyTreeState(
      *transform,
      contents.Clip().IsAncestorOf(chunk.Clip()) ? contents.Clip()
                                                 : chunk.Clip(),
      contents.Effect().IsAncestorOf(chunk.Effect())
          ? contents.Effect()
          : EffectPaintPropertyNode::Root());
}

HeapVector<Member<Run>> RunsOf(const PaintArtifact& artifact,
                       const PropertyTreeState& viewport,
                       const PropertyTreeState& contents) {
  HeapVector<Member<Run>> runs;
  const PaintChunks& chunks = artifact.GetPaintChunks();
  for (wtf_size_t i = 0; i < chunks.size(); ++i) {
    const PaintChunk& chunk = chunks[i];
    if (!chunk.DrawsContent() ||
        IsScrollbarOf(artifact, i, contents.Transform())) {
      continue;
    }
    const std::optional<PropertyTreeState> space =
        SpaceOf(chunk.properties.Unalias(), viewport, contents);
    if (!space) {
      continue;
    }
    const ForeignLayerDisplayItem* foreign = ForeignLayerIn(artifact, i);
    if (foreign && !foreign->GetLayer()->AsSurfaceLayer()) {
      continue;
    }
    const PaintChunkSubset subset(artifact, chunk);
    if (!foreign && !runs.empty() && !runs.back()->shows_surface &&
        PropertyTreeState(runs.back()->state) == *space) {
      runs.back()->chunks.Merge(subset);
      continue;
    }
    runs.push_back(MakeGarbageCollected<Run>(
        *space, &space->Transform() == &contents.Transform(), subset,
        foreign != nullptr));
  }
  return runs;
}

// How see-through each chunk is in its layer. The page's own compositor can
// change an opacity with no raster invalidation, which here is in the drawing.
Vector<float> OpacitiesOf(const Run& run) {
  Vector<float> opacities;
  opacities.ReserveInitialCapacity(run.chunks.size());
  const EffectPaintPropertyNode& outside =
      PropertyTreeState(run.state).Effect();
  for (const PaintChunk& chunk : run.chunks) {
    float opacity = 1;
    for (const EffectPaintPropertyNode* effect =
             &chunk.properties.Effect().Unalias();
         effect != &outside; effect = effect->UnaliasedParent()) {
      opacity *= effect->Opacity();
    }
    opacities.push_back(opacity);
  }
  return opacities;
}

}  // namespace

// What one run draws.
class DomicilePlaceDrawing final
    : public GarbageCollected<DomicilePlaceDrawing>,
      public cc::ContentLayerClient,
      public RasterInvalidator::Callback {
 public:
  explicit DomicilePlaceDrawing(bool shows_surface)
      : raster_invalidator_(MakeGarbageCollected<RasterInvalidator>(*this)) {
    if (shows_surface) {
      surface_ = cc::SurfaceLayer::Create();
      surface_->SetIsDrawable(true);
      layer_ = cc::Layer::Create();
      layer_->SetMasksToBounds(true);
      layer_->AddChild(surface_);
    } else {
      picture_ = cc::PictureLayer::Create(this);
      picture_->SetIsDrawable(true);
      layer_ = picture_;
    }
  }

  ~DomicilePlaceDrawing() override {
    if (picture_) {
      picture_->ClearClient();
    }
  }

  bool ShowsSurface() const { return !!surface_; }
  const scoped_refptr<cc::Layer>& Layer() const { return layer_; }

  void Update(const Run& run) {
    scrolls_ = run.scrolls;
    if (surface_) {
      UpdateSurface(run);
    } else {
      UpdatePicture(run);
    }
  }

  void Arrange(const gfx::PointF& place) {
    layer_->SetPosition(scrolls_ ? origin_ - place.OffsetFromOrigin()
                                 : origin_);
  }

  // cc::ContentLayerClient:
  scoped_refptr<cc::DisplayItemList> PaintContentsToDisplayList() override {
    return list_;
  }
  bool FillsBoundsCompletely() const override { return false; }

  // RasterInvalidator::Callback:
  void InvalidateRect(const gfx::Rect& rect) override {
    list_ = nullptr;
    picture_->SetNeedsDisplayRect(rect);
  }

  void Trace(Visitor* visitor) const { visitor->Trace(raster_invalidator_); }

 private:
  void UpdatePicture(const Run& run) {
    const PropertyTreeState state(run.state);
    ChunkToLayerMapper mapper(state, gfx::Vector2dF());
    gfx::Rect bounds;
    for (const PaintChunk& chunk : run.chunks) {
      mapper.SwitchToChunk(chunk);
      bounds.Union(mapper.MapVisualRect(chunk.drawable_bounds));
    }
    const gfx::Vector2dF offset(bounds.OffsetFromOrigin());
    origin_ = gfx::PointF(bounds.origin());

    raster_invalidator_->Generate(run.chunks, offset, bounds.size(), state);
    Vector<float> opacities = OpacitiesOf(run);
    if (opacities != opacities_) {
      opacities_ = std::move(opacities);
      InvalidateRect(gfx::Rect(bounds.size()));
    }
    if (list_ && picture_->bounds() == bounds.size()) {
      return;
    }
    picture_->SetBounds(bounds.size());
    list_ = base::MakeRefCounted<cc::DisplayItemList>();
    PaintChunksToCcLayer::ConvertInto(
        run.chunks, state, offset, /*under_invalidation_checking_params=*/
        nullptr, *list_, /*expected_frame_origin=*/nullptr,
        PaintChunksToCcLayer::ScrollersInPage::kDrawnInPlace);
    list_->Finalize();
  }

  // Shows the same surface as the page's layer, in a layer of its own: a cc
  // layer is in one tree.
  void UpdateSurface(const Run& run) {
    const PropertyTreeState state(run.state);
    const PropertyTreeState chunk = run.chunks[0].properties.Unalias();
    const auto& item =
        To<ForeignLayerDisplayItem>(*run.chunks.begin().DisplayItems().begin());
    const cc::Layer& page_layer = *item.GetLayer();
    const cc::SurfaceLayer& page_surface = *page_layer.AsSurfaceLayer();

    const gfx::Rect box(item.VisualRect().origin(),
                        page_layer.bounds());
    gfx::Transform transform = GeometryMapper::SourceToDestinationProjection(
        chunk.Transform(), state.Transform());
    gfx::RectF shown = transform.MapRect(gfx::RectF(box));
    shown.Intersect(
        GeometryMapper::LocalToAncestorClipRect(chunk, state).Rect());
    const gfx::Rect clip = gfx::ToEnclosingRect(shown);

    origin_ = gfx::PointF(clip.origin());
    layer_->SetBounds(clip.size());
    transform.PostTranslate(-clip.OffsetFromOrigin());
    transform.Translate(box.OffsetFromOrigin());
    surface_->SetTransform(transform);
    surface_->SetBounds(box.size());
    surface_->SetStretchContentToFillBounds(
        page_surface.stretch_content_to_fill_bounds());
    surface_->SetSurfaceId(page_surface.surface_id(),
                           cc::DeadlinePolicy::UseExistingDeadline());
  }

  // The layer in the tree: `picture_`, or `surface_`'s clip.
  scoped_refptr<cc::Layer> layer_;
  scoped_refptr<cc::PictureLayer> picture_;
  scoped_refptr<cc::SurfaceLayer> surface_;
  scoped_refptr<cc::DisplayItemList> list_;
  Member<RasterInvalidator> raster_invalidator_;
  Vector<float> opacities_;
  bool scrolls_ = false;
  // The layer's corner in the space it draws in.
  gfx::PointF origin_;
};

DomicilePlaceLayers::DomicilePlaceLayers()
    : root_(cc::Layer::Create()), page_(cc::Layer::Create()) {
  root_->SetMasksToBounds(true);
  root_->AddChild(page_);
}

void DomicilePlaceLayers::Update(const PaintArtifact& artifact,
                                 const PropertyTreeState& viewport,
                                 const PropertyTreeState& contents,
                                 const gfx::Size& viewport_size) {
  viewport_size_ = viewport_size;
  const ScrollPaintPropertyNode* scroller = contents.Transform().ScrollNode();
  contents_size_ = scroller ? gfx::SizeF(scroller->ContentsRect().size())
                            : gfx::SizeF(viewport_size);

  const HeapVector<Member<Run>> runs = RunsOf(artifact, viewport, contents);
  for (wtf_size_t i = 0; i < runs.size(); ++i) {
    const bool shows_surface = runs[i]->shows_surface;
    if (i == drawings_.size()) {
      drawings_.push_back(
          MakeGarbageCollected<DomicilePlaceDrawing>(shows_surface));
    } else if (drawings_[i]->ShowsSurface() != shows_surface) {
      drawings_[i] = MakeGarbageCollected<DomicilePlaceDrawing>(shows_surface);
    }
    drawings_[i]->Update(*runs[i]);
  }
  drawings_.Shrink(runs.size());

  cc::LayerList layers;
  for (const auto& drawing : drawings_) {
    layers.push_back(drawing->Layer());
  }
  // `Layer::SetChildLayerList` is only for a host with layer lists.
  if (page_->children() != layers) {
    page_->RemoveAllChildren();
    for (auto& layer : layers) {
      page_->AddChild(std::move(layer));
    }
  }
  Arrange();
}

void DomicilePlaceLayers::SetSurfaceSize(const gfx::Size& size) {
  surface_size_ = size;
  root_->SetBounds(size);
  Arrange();
}

void DomicilePlaceLayers::SetPlace(const gfx::PointF& place) {
  asked_place_ = place;
  Arrange();
}

gfx::PointF DomicilePlaceLayers::PlaceInPage() const {
  if (viewport_size_.IsEmpty()) {
    return asked_place_;
  }
  const float scale = Scale();
  const auto keep = [scale](float asked, float page, int surface) {
    return std::clamp(asked, 0.f, std::max(0.f, page - surface / scale));
  };
  return gfx::PointF(
      keep(asked_place_.x(), contents_size_.width(), surface_size_.width()),
      keep(asked_place_.y(), contents_size_.height(), surface_size_.height()));
}

gfx::PointF DomicilePlaceLayers::Place() const {
  const float scale = Scale();
  gfx::PointF place = PlaceInPage();
  place.Scale(scale);
  place = gfx::PointF(std::round(place.x()), std::round(place.y()));
  place.Scale(1 / scale);
  return place;
}

float DomicilePlaceLayers::Scale() const {
  return surface_size_.IsEmpty() || viewport_size_.IsEmpty()
             ? 1.f
             : static_cast<float>(surface_size_.width()) /
                   viewport_size_.width();
}

void DomicilePlaceLayers::Arrange() {
  page_->SetTransform(gfx::Transform::MakeScale(Scale()));
  const gfx::PointF place = Place();
  for (const auto& drawing : drawings_) {
    drawing->Arrange(place);
  }
}

void DomicilePlaceLayers::Trace(Visitor* visitor) const {
  visitor->Trace(drawings_);
}

}  // namespace blink
