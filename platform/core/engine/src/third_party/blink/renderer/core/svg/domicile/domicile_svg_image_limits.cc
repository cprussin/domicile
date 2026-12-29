// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/renderer/core/svg/domicile/domicile_svg_image_limits.h"

#include <algorithm>
#include <cmath>
#include <limits>

#include "base/check.h"
#include "cc/paint/paint_flags.h"
#include "cc/paint/paint_op.h"
#include "cc/paint/paint_op_buffer.h"
#include "cc/paint/paint_op_buffer_iterator.h"
#include "cc/paint/paint_record.h"
#include "cc/paint/paint_shader.h"
#include "third_party/blink/renderer/core/dom/character_data.h"
#include "third_party/blink/renderer/core/dom/document.h"
#include "third_party/blink/renderer/core/dom/element.h"
#include "third_party/blink/renderer/core/dom/node_traversal.h"
#include "third_party/blink/renderer/core/frame/local_frame_view.h"
#include "third_party/blink/renderer/core/page/page.h"
#include "third_party/blink/renderer/core/svg/graphics/svg_image_chrome_client.h"
#include "third_party/blink/renderer/core/svg/svg_element.h"
#include "third_party/blink/renderer/core/xlink_names.h"
#include "third_party/blink/renderer/platform/wtf/casting.h"
#include "third_party/blink/renderer/platform/wtf/hash_map.h"
#include "third_party/blink/renderer/platform/wtf/vector.h"
#include "third_party/blink/renderer/platform/wtf/wtf.h"

namespace blink {

namespace {

// Times over an image may repeat what its file writes, past each limit.
constexpr int64_t kMostRepeats = 10;

// Cloned elements. Cloning and laying out 10,000 takes about 0.1 s. Of 69,000
// desktop icons, the one that clones the most clones 130.
constexpr int64_t kMostClones = 10'000;

// Characters of attributes and text that take as long as an element.
constexpr int64_t kCharactersPerElement = 1'024;

// Points of cloned lines that have markers. This many take about 0.2 s.
constexpr int64_t kMostMarkers = 2'000'000;

// Elements in images inside an image, painted again for another size or the
// like. This many take under a second. Each image costs some more than its
// elements.
constexpr int64_t kMostRepainted = 150'000;
constexpr int64_t kRepaintCost = 10;

// Steps spent recording markers and filters, how many of them each element
// takes, and those each marker the file writes has for free: a line may have
// one at every point.
constexpr double kMostRecorded = 100'000;
constexpr double kOpsPerElement = 10;
constexpr double kFreeMarkerOps = 50;

// Steps in an image's drawing, and layers as large as the image. One the size
// of a screen takes about 10 ms, and one of a few pixels as long as some steps.
constexpr double kMostOps = 1'000'000;
constexpr double kOpsPerLayer = 10;
constexpr double kMostLayers = 200;
constexpr double kLayersPerElement = 3;

// The outermost image being painted. Images are painted on one thread.
DomicileSvgImagePaint* g_outermost = nullptr;
uint64_t g_last_serial = 0;

// The pattern `op` fills with, or null.
const cc::PaintRecord* PatternOf(const cc::PaintOp& op) {
  if (!op.IsPaintOpWithFlags()) {
    return nullptr;
  }
  const cc::PaintShader* shader =
      static_cast<const cc::PaintOpWithFlags&>(op).flags.getShader();
  return shader && shader->shader_type() == cc::PaintShader::Type::kPaintRecord
             ? shader->paint_record()
             : nullptr;
}

bool HasFilter(const cc::PaintOp& op) {
  return op.GetType() == cc::PaintOpType::kSaveLayerFilters ||
         (op.IsPaintOpWithFlags() &&
          static_cast<const cc::PaintOpWithFlags&>(op).flags.getImageFilter());
}

// The bounds of the layer `op` starts, or null if it starts none.
const SkRect* LayerOf(const cc::PaintOp& op) {
  switch (op.GetType()) {
    case cc::PaintOpType::kSaveLayer:
      return &static_cast<const cc::SaveLayerOp&>(op).bounds;
    case cc::PaintOpType::kSaveLayerAlpha:
      return &static_cast<const cc::SaveLayerAlphaOp&>(op).bounds;
    case cc::PaintOpType::kSaveLayerFilters:
      return &static_cast<const cc::SaveLayerFiltersOp&>(op).bounds;
    default:
      return nullptr;
  }
}

// The most that `matrix` multiplies the area of a square by, however it is
// turned: the square of its largest stretch.
double AreaScaleOf(const SkM44& matrix) {
  if (matrix.rc(3, 0) != 0 || matrix.rc(3, 1) != 0 || matrix.rc(3, 3) != 1) {
    return std::numeric_limits<double>::infinity();
  }
  const double a = matrix.rc(0, 0);
  const double b = matrix.rc(0, 1);
  const double c = matrix.rc(1, 0);
  const double d = matrix.rc(1, 1);
  const double sum = a * a + b * b + c * c + d * d;
  const double determinant = a * d - b * c;
  return (sum +
          std::sqrt(std::max(0.0, sum * sum - 4 * determinant * determinant))) /
         2;
}

// How large a layer may be, as a record's steps go by. Never too small: a
// layer is as large as the upright box around it, so this takes the square of
// its diagonal, which holds however it is turned.
class LayerArea {
  STACK_ALLOCATED();

 public:
  double Scale() const { return now_.scale; }

  double Of(const SkRect& bounds) const {
    // As cc::PaintOp::IsUnsetRect, which only an op can call.
    return bounds.fLeft == SK_ScalarInfinity
               ? now_.clip
               : std::min(now_.clip, AreaOf(bounds));
  }

  void Pass(const cc::PaintOp& op) {
    switch (op.GetType()) {
      case cc::PaintOpType::kSave:
      case cc::PaintOpType::kSaveLayer:
      case cc::PaintOpType::kSaveLayerAlpha:
      case cc::PaintOpType::kSaveLayerFilters:
        saved_.push_back(now_);
        break;
      case cc::PaintOpType::kRestore:
        if (!saved_.empty()) {
          now_ = saved_.back();
          saved_.pop_back();
        }
        break;
      case cc::PaintOpType::kClipRect: {
        const auto& clip = static_cast<const cc::ClipRectOp&>(op);
        if (clip.op == SkClipOp::kIntersect) {
          now_.clip = std::min(now_.clip, AreaOf(clip.rect));
        }
        break;
      }
      case cc::PaintOpType::kScale: {
        const auto& scale = static_cast<const cc::ScaleOp&>(op);
        now_.scale *=
            std::max(double{scale.sx} * scale.sx, double{scale.sy} * scale.sy);
        break;
      }
      case cc::PaintOpType::kConcat:
        now_.scale *= AreaScaleOf(static_cast<const cc::ConcatOp&>(op).matrix);
        break;
      case cc::PaintOpType::kSetMatrix:
        now_.scale =
            AreaScaleOf(static_cast<const cc::SetMatrixOp&>(op).matrix);
        break;
      default:
        break;
    }
  }

 private:
  struct State {
    DISALLOW_NEW();

    double scale = 1;
    double clip = std::numeric_limits<double>::infinity();
  };

  double AreaOf(const SkRect& rect) const {
    const double width = rect.width();
    const double height = rect.height();
    return now_.scale * (width * width + height * height);
  }

  State now_;
  Vector<State> saved_;
};

// Adds up an image's drawing. Reads each record once, however often it is
// drawn, so this takes no longer than the image took to record.
class WorkCounter {
  STACK_ALLOCATED();

 public:
  // All there is to draw in `record`, with every repeat. No layer is larger
  // than `most_area`, the size of what it is drawn on.
  DomicileSvgWork Drawn(
      const cc::PaintRecord& record,
      double most_area = std::numeric_limits<double>::infinity()) {
    const cc::PaintOpBuffer* buffer = &record.buffer();
    const auto known = drawn_.find(buffer);
    if (known != drawn_.end()) {
      return known->value;
    }
    DomicileSvgWork own;
    DomicileSvgWork drawn;
    LayerArea area;
    for (const cc::PaintOp& op : record) {
      own.ops += 1;
      if (const SkRect* bounds = LayerOf(op)) {
        own.ops += kOpsPerLayer;
        own.sized_layers += 1;
        own.layer_area += std::min(most_area, area.Of(*bounds));
      }
      area.Pass(op);
      own.filters |= HasFilter(op);
      if (op.GetType() == cc::PaintOpType::kDrawRecord) {
        DomicileSvgWork inner =
            Drawn(static_cast<const cc::DrawRecordOp&>(op).record);
        if (inner.sized_layers > 0) {
          inner.layer_area = std::min(inner.sized_layers * most_area,
                                      inner.layer_area * area.Scale());
        }
        drawn.Add(inner);
      } else if (const cc::PaintRecord* pattern = PatternOf(op)) {
        // Drawn into a tile first, which costs what a layer does.
        own.layers += 1;
        drawn.Add(Drawn(*pattern).WithWholeLayers());
      }
    }
    drawn.Add(own);
    written_.Add(own);
    drawn_.Set(buffer, drawn);
    return drawn;
  }

  // What was read so far, without the repeats.
  const DomicileSvgWork& Written() const { return written_; }

 private:
  HashMap<const cc::PaintOpBuffer*, DomicileSvgWork> drawn_;
  DomicileSvgWork written_;
};

// How many elements `root` and all in it take as long as, or more than `most`
// if there are more.
int64_t Cost(const Node& root, int64_t most) {
  int64_t elements = 0;
  int64_t characters = 0;
  const auto cost = [&] {
    return elements + characters / kCharactersPerElement;
  };
  for (const Node* node = &root; node && cost() <= most;
       node = NodeTraversal::Next(*node, &root)) {
    if (const auto* element = DynamicTo<Element>(*node)) {
      ++elements;
      for (const Attribute& attribute : element->AttributesWithoutUpdate()) {
        // An image in the file is read once, however long.
        if (attribute.LocalName() != xlink_names::kHrefAttr.LocalName()) {
          characters += attribute.Value().length();
        }
      }
    } else if (const auto* text = DynamicTo<CharacterData>(*node)) {
      characters += text->length();
    }
  }
  return cost();
}

}  // namespace

// static
DomicileSvgCloneLimit* DomicileSvgCloneLimit::For(const Document& document) {
  Page* page = document.GetPage();
  if (!page) {
    return nullptr;
  }
  auto* client = DynamicTo<IsolatedSVGChromeClient>(page->GetChromeClient());
  return client ? &client->DomicileCloneLimit() : nullptr;
}

int64_t DomicileSvgCloneLimit::Written(const Document& document) {
  if (!written_) {
    written_ = Cost(document, std::numeric_limits<int64_t>::max());
  }
  return *written_;
}

bool DomicileSvgCloneLimit::Take(const Document& document,
                                 const SVGElement& target,
                                 int64_t& taken) {
  if (refused_) {
    return false;
  }
  const int64_t left = kMostClones + kMostRepeats * Written(document) - clones_;
  const int64_t cost = Cost(target, left);
  if (cost > left) {
    refused_ = true;
    return false;
  }
  clones_ += cost;
  taken += cost;
  return true;
}

void DomicileSvgCloneLimit::GiveBack(int64_t& taken) {
  if (taken > 0) {
    refused_ = false;
  }
  clones_ -= taken;
  taken = 0;
}

bool DomicileSvgCloneLimit::MayPlaceMarkers() const {
  return markers_ < kMostMarkers;
}

void DomicileSvgCloneLimit::PlacedMarkers(size_t points, int64_t& placed) {
  markers_ += points;
  placed += points;
}

void DomicileSvgCloneLimit::GiveBackMarkers(int64_t& placed) {
  markers_ -= placed;
  placed = 0;
}

void DomicileSvgWork::Add(const DomicileSvgWork& other) {
  ops += other.ops;
  layers += other.layers;
  sized_layers += other.sized_layers;
  layer_area += other.layer_area;
  filters |= other.filters;
}

DomicileSvgWork DomicileSvgWork::WithWholeLayers() const {
  return {.ops = ops, .layers = layers + sized_layers, .filters = filters};
}

DomicileSvgImagePaint::DomicileSvgImagePaint(const Document& document)
    : outermost_(g_outermost ? g_outermost : this),
      image_(DomicileSvgCloneLimit::For(document)),
      document_(document),
      serial_(g_outermost ? 0 : ++g_last_serial) {
  DCHECK(IsMainThread());
  g_outermost = outermost_;
  if (image_ && image_->covered_by_ != outermost_->serial_) {
    first_ = true;
    image_->covered_by_ = outermost_->serial_;
    outermost_->written_ += image_->Written(document_);
  }
}

DomicileSvgImagePaint::~DomicileSvgImagePaint() {
  if (outermost_ == this) {
    g_outermost = nullptr;
  }
}

// static
DomicileSvgImagePaint* DomicileSvgImagePaint::Current() {
  return g_outermost;
}

bool DomicileSvgImagePaint::MayPaint(const DomicileSvgPaintedFor& painted_for) {
  if (!image_) {
    return true;
  }
  const bool changed = image_->painted_for_ != painted_for;
  image_->painted_for_ = painted_for;
  if (outermost_ == this || first_) {
    return true;
  }
  outermost_->repainted_ +=
      changed ? kRepaintCost + image_->Written(document_) + image_->clones_ : 1;
  return outermost_->repainted_ <=
         kMostRepainted + kMostRepeats * outermost_->written_;
}

bool DomicileSvgImagePaint::MayDraw(const cc::PaintRecord& record) {
  const double area =
      std::max(1.0, static_cast<double>(document_.View()->Size().Area64()));
  WorkCounter counter;
  const DomicileSvgWork drawn = counter.Drawn(record, area);
  outermost_->last_image_ = drawn.WithWholeLayers();
  return drawn.ops <= kMostOps + kMostRepeats * counter.Written().ops &&
         drawn.layers + drawn.layer_area / area <= outermost_->MostLayers();
}

double DomicileSvgImagePaint::MostLayers() const {
  return kMostLayers + kLayersPerElement * written_;
}

bool DomicileSvgImagePaint::MayDrawMarker() const {
  return recorded_ <= kMostRecorded + kMostRepeats * kOpsPerElement * written_;
}

void DomicileSvgImagePaint::DrewMarker(size_t ops, bool repeated) {
  recorded_ += std::max(0.0, ops - (repeated ? 0 : kFreeMarkerOps));
}

bool DomicileSvgImagePaint::MayDrawInFilter(const cc::PaintRecord& record) {
  WorkCounter counter;
  return MayDrawInFilter(counter.Drawn(record).WithWholeLayers());
}

bool DomicileSvgImagePaint::MayDrawLastImageInFilter() {
  return MayDrawInFilter(last_image_);
}

bool DomicileSvgImagePaint::MayDrawInFilter(const DomicileSvgWork& work) {
  if (work.filters) {
    return false;
  }
  recorded_ += work.ops;
  filter_layers_ += 1 + work.layers;
  return filter_layers_ <= MostLayers() && MayDrawMarker();
}

}  // namespace blink
