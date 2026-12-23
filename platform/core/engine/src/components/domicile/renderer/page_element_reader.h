// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_READER_H_
#define COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_READER_H_

#include <cstdint>
#include <memory>
#include <string>

#include "base/memory/raw_ref.h"
#include "base/timer/timer.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "third_party/blink/public/web/web_element.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/rect_f.h"

namespace blink {
class WebAXContext;
class WebLocalFrame;
}  // namespace blink

namespace domicile {

// Reads the elements of a frame's document as mojom::PageElements answers
// them, from Blink rather than a script, so the page has no part in it.
//
// Naming an element builds the document's accessibility tree, which then costs
// the page on every layout. It is kept a little while after a read, as a
// shell's next one is usually the pointer's next move, then dropped.
class PageElementReader {
 public:
  // `frame` outlives this, and is its own widget's root.
  explicit PageElementReader(blink::WebLocalFrame& frame);
  PageElementReader(const PageElementReader&) = delete;
  PageElementReader& operator=(const PageElementReader&) = delete;
  ~PageElementReader();

  // The element ElementAt means, or a null one: the deepest at `at`, but never
  // one the engine draws inside another, such as an `<input>`'s own parts.
  blink::WebElement At(const gfx::PointF& at) const;

  // The element `ref` names in this document, or a null one.
  blink::WebElement For(int32_t ref) const;

  mojom::PointedElementPtr Describe(const blink::WebElement& element);

  // `element`'s box now, as PageElement.box.
  gfx::RectF BoxOf(const blink::WebElement& element) const;

  // Where the elements of `refs` and `selector` are, as Outlined says it.
  mojom::PageOutlinesPtr Outline(const std::vector<int32_t>& refs,
                                 const std::string& selector) const;

 private:
  mojom::PageElementPtr Read(const blink::WebElement& element);

  // Turns the document's accessibility tree on, and off once reads stop.
  void KeepAccessible();
  void DropAccessible();

  const raw_ref<blink::WebLocalFrame> frame_;
  std::unique_ptr<blink::WebAXContext> accessible_;
  base::OneShotTimer drop_accessible_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_READER_H_
