// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_WATCH_H_
#define COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_WATCH_H_

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/raw_ref.h"
#include "base/timer/timer.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "mojo/public/cpp/bindings/associated_receiver.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "mojo/public/cpp/bindings/pending_associated_receiver.h"
#include "mojo/public/cpp/bindings/pending_associated_remote.h"
#include "third_party/blink/public/web/web_domicile_drawn_watch.h"
#include "ui/gfx/geometry/point_f.h"

namespace blink {
class WebLocalFrame;
}  // namespace blink

namespace domicile {

class PageElementReader;

// Follows the element under a point and the elements a shell outlines, for
// one document, as mojom::PageElementsWatch says. It looks again each time
// the page draws, so a page that is still costs nothing.
class PageElementWatch final : public mojom::PageElementsWatch {
 public:
  // `frame` and `reader` outlive this. `closed` runs once the browser closes
  // `watch`, and may delete this.
  PageElementWatch(
      blink::WebLocalFrame& frame,
      PageElementReader& reader,
      mojo::PendingAssociatedReceiver<mojom::PageElementsWatch> watch,
      mojo::PendingAssociatedRemote<mojom::PageElementsWatcher> watcher,
      base::OnceClosure closed);
  PageElementWatch(const PageElementWatch&) = delete;
  PageElementWatch& operator=(const PageElementWatch&) = delete;
  ~PageElementWatch() override;

  // mojom::PageElementsWatch:
  void PointTo(const std::optional<gfx::PointF>& at) override;
  void Outline(const std::vector<int32_t>& refs,
               const std::string& selector) override;

 private:
  // Looks in a task of its own: the page is still drawing when it says it
  // drew, and must not be made to lay out again there.
  void LookSoon();
  void Look();

  void LookUnderPointer();
  void LookAtOutlines();

  // Whether `pointed_` describes the element `ref` still, once its boxes are
  // read again.
  bool RefreshBoxes(int32_t ref);

  const raw_ref<PageElementReader> reader_;
  mojo::AssociatedReceiver<mojom::PageElementsWatch> receiver_;
  mojo::AssociatedRemote<mojom::PageElementsWatcher> watcher_;
  std::optional<gfx::PointF> at_;
  std::vector<int32_t> refs_;
  std::string selector_;
  // What was last found, and what was last sent of the outlines.
  mojom::PointedElementPtr pointed_;
  mojom::PageOutlinesPtr outlined_ = mojom::PageOutlines::New();
  base::OneShotTimer look_;
  // Last, so nothing is heard once the rest is going.
  blink::WebDomicileDrawnWatch drawn_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENT_WATCH_H_
