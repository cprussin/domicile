// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_PLATFORM_GRAPHICS_COMPOSITING_DOMICILE_PLACE_LAYERS_H_
#define THIRD_PARTY_BLINK_RENDERER_PLATFORM_GRAPHICS_COMPOSITING_DOMICILE_PLACE_LAYERS_H_

#include "base/memory/scoped_refptr.h"
#include "cc/layers/layer.h"
#include "third_party/blink/renderer/platform/graphics/paint/property_tree_state.h"
#include "third_party/blink/renderer/platform/heap/collection_support/heap_vector.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/heap/member.h"
#include "third_party/blink/renderer/platform/platform_export.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/geometry/size_f.h"

namespace blink {

class DomicilePlaceDrawing;
class PaintArtifact;

// A page drawn a second time, scrolled elsewhere: cc layers for a tree of
// their own (DomicilePlaceCompositor), made from what the page already
// painted. The page is laid out and painted once, so both drawings are always
// the same page.
//
// What scrolls with the page is drawn in the space of the page's scrolled
// contents, which the page's own scroll offset doesn't change. What doesn't,
// such as a fixed header, is drawn where the page has it.
//
// Not drawn: canvases and other content whose cc layer isn't a surface, the
// page's own scrollbars, and anything over the page such as DevTools' outlines.
// A compositor animation stands where the page last painted it.
class PLATFORM_EXPORT DomicilePlaceLayers final
    : public GarbageCollected<DomicilePlaceLayers> {
 public:
  DomicilePlaceLayers();
  DomicilePlaceLayers(const DomicilePlaceLayers&) = delete;
  DomicilePlaceLayers& operator=(const DomicilePlaceLayers&) = delete;

  // The root of the tree, as big as the surface.
  const scoped_refptr<cc::Layer>& Root() const { return root_; }

  // Draws `artifact`, the page's latest. Every one must come here, as each
  // says only what changed since the one before. `viewport` and `contents` are
  // the page's property tree states outside its scroller and in it, and
  // `viewport_size` is the scroller's box. Call before the page's own
  // compositor hears of the artifact, which forgets the changes.
  void Update(const PaintArtifact& artifact,
              const PropertyTreeState& viewport,
              const PropertyTreeState& contents,
              const gfx::Size& viewport_size);

  // The surface is `size` pixels. The page is as wide as it was laid out, so
  // it is scaled to fit.
  void SetSurfaceSize(const gfx::Size& size);

  // Scrolls to `place`, in the page's pixels, or as near as the page goes.
  void SetPlace(const gfx::PointF& place);

  // `place`, kept in the page. As it was asked for until the page paints.
  gfx::PointF PlaceInPage() const;
  // Where it is drawn: on a whole pixel, so text is as sharp as the page's.
  gfx::PointF Place() const;

  void Trace(Visitor*) const;

 private:
  void Arrange();
  float Scale() const;

  const scoped_refptr<cc::Layer> root_;
  // Holds the drawings, scaled.
  const scoped_refptr<cc::Layer> page_;
  HeapVector<Member<DomicilePlaceDrawing>> drawings_;

  gfx::Size surface_size_;
  gfx::Size viewport_size_;
  gfx::SizeF contents_size_;
  gfx::PointF asked_place_;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_PLATFORM_GRAPHICS_COMPOSITING_DOMICILE_PLACE_LAYERS_H_
