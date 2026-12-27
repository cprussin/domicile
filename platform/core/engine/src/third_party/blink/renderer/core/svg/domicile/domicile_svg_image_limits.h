// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef THIRD_PARTY_BLINK_RENDERER_CORE_SVG_DOMICILE_DOMICILE_SVG_IMAGE_LIMITS_H_
#define THIRD_PARTY_BLINK_RENDERER_CORE_SVG_DOMICILE_DOMICILE_SVG_IMAGE_LIMITS_H_

#include <cstddef>
#include <cstdint>
#include <optional>

#include "base/memory/raw_ptr_exclusion.h"
#include "third_party/blink/renderer/core/core_export.h"
#include "third_party/blink/renderer/platform/geometry/physical_size.h"
#include "third_party/blink/renderer/platform/wtf/allocator/allocator.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace cc {
class PaintRecord;
}

namespace blink {

class Document;
class SVGElement;

// How much one SVG image may repeat itself.
//
// A `<use>`, a marker, a mask, a pattern, a filter or an image inside it
// repeats what it names, which may repeat something in turn, so a file of a
// kilobyte can ask for billions of elements. Each limit is a fixed number plus
// some for each element the file itself writes, so an image as large as its
// file says is drawn whole.
//
// For an SVG drawn as an image. One in a page has no limits, and a file a page
// takes a mask or the like from only that on clones.

// What an image was painted for. Painting it for another lays it out again.
struct DomicileSvgPaintedFor {
  DISALLOW_NEW();

  PhysicalSize size;
  gfx::Vector2dF scale;
  // The SVGImageViewInfo. Only compared, so it may be gone.
  RAW_PTR_EXCLUSION const void* view = nullptr;
  bool dark_mode = false;

  bool operator==(const DomicileSvgPaintedFor&) const = default;
};

// How many elements an image's `<use>` elements may clone. Its document's
// chrome client has one.
class CORE_EXPORT DomicileSvgCloneLimit {
  DISALLOW_NEW();

 public:
  // The limit of the image `document` is, or null if it isn't one.
  static DomicileSvgCloneLimit* For(const Document& document);

  // Whether a `<use>` in `document` may clone `target` and all in it. Adds
  // what it costs to `taken`, to give back once the clone is gone. After one
  // is refused no other may, until some are given back.
  bool Take(const Document& document, const SVGElement& target, int64_t& taken);
  void GiveBack(int64_t& taken);

  // Whether a cloned line may have markers. Adds the `points` it has one at to
  // `placed`, to give back once they are gone.
  bool MayPlaceMarkers() const;
  void PlacedMarkers(size_t points, int64_t& placed);
  void GiveBackMarkers(int64_t& placed);

 private:
  friend class DomicileSvgImagePaint;

  // How much the file of `document` writes, clones left out, in elements.
  int64_t Written(const Document& document);

  int64_t clones_ = 0;
  bool refused_ = false;
  int64_t markers_ = 0;
  // Counted once: nothing adds elements to an image but `<use>`.
  std::optional<int64_t> written_;
  // The last DomicileSvgImagePaint that covered this image.
  uint64_t covered_by_ = 0;
  std::optional<DomicileSvgPaintedFor> painted_for_;
};

// How much there is to draw. A double, since repeats of repeats overflow.
struct DomicileSvgWork {
  DISALLOW_NEW();

  double ops = 0;
  // Layers that count as large as the image, and the others with their area.
  double layers = 0;
  double sized_layers = 0;
  double layer_area = 0;
  bool filters = false;

  void Add(const DomicileSvgWork& other);
  // The same, with every layer as large as the image: for what is drawn at a
  // size that can't be told.
  DomicileSvgWork WithWholeLayers() const;
};

// An image being painted or laid out, with the images inside it, which count
// against the limits of the outermost.
class CORE_EXPORT DomicileSvgImagePaint {
  STACK_ALLOCATED();

 public:
  explicit DomicileSvgImagePaint(const Document& document);
  DomicileSvgImagePaint(const DomicileSvgImagePaint&) = delete;
  DomicileSvgImagePaint& operator=(const DomicileSvgImagePaint&) = delete;
  ~DomicileSvgImagePaint();

  // The outermost image being painted, or null.
  static DomicileSvgImagePaint* Current();

  // Whether this image may be painted.
  bool MayPaint(const DomicileSvgPaintedFor& painted_for);
  // Whether `record`, this image's drawing, repeats little enough to be drawn.
  bool MayDraw(const cc::PaintRecord& record);

  // For the outermost.
  bool MayDrawMarker() const;
  // A marker was drawn in `ops` steps. `repeated` is one in another marker, or
  // on a clone.
  void DrewMarker(size_t ops, bool repeated);
  // Whether an `<feImage>` may draw `record`, or the image painted last. One
  // that itself has a filter may not: how much that draws can't be read back.
  bool MayDrawInFilter(const cc::PaintRecord& record);
  bool MayDrawLastImageInFilter();

 private:
  bool MayDrawInFilter(const DomicileSvgWork& work);
  double MostLayers() const;

  DomicileSvgImagePaint* const outermost_;
  DomicileSvgCloneLimit* const image_;
  const Document& document_;
  // Whether the outermost has not covered this image before.
  bool first_ = false;

  // The rest is the outermost's.
  const uint64_t serial_;
  // The elements written by the files of the images covered.
  int64_t written_ = 0;
  // Steps spent on markers and filters.
  double recorded_ = 0;
  double filter_layers_ = 0;
  // Elements painted again, in images inside this one.
  int64_t repainted_ = 0;
  DomicileSvgWork last_image_;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_CORE_SVG_DOMICILE_DOMICILE_SVG_IMAGE_LIMITS_H_
