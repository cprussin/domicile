// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENTS_AGENT_H_
#define COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENTS_AGENT_H_

#include <cstdint>
#include <memory>

#include "base/memory/weak_ptr.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "content/public/renderer/render_frame_observer.h"
#include "mojo/public/cpp/bindings/associated_receiver_set.h"
#include "mojo/public/cpp/bindings/pending_associated_receiver.h"
#include "mojo/public/cpp/bindings/pending_associated_remote.h"

namespace domicile {

class PageElementReader;
class PageElementWatch;

// A frame's mojom::PageElements. Every frame has one, which does nothing until
// the browser asks.
class PageElementsAgent final : public content::RenderFrameObserver,
                                public mojom::PageElements {
 public:
  // Gives `frame` one. The frame owns it.
  static void Attach(content::RenderFrame* frame);

  PageElementsAgent(const PageElementsAgent&) = delete;
  PageElementsAgent& operator=(const PageElementsAgent&) = delete;
  ~PageElementsAgent() override;

  // content::RenderFrameObserver:
  void OnDestruct() override;

  // mojom::PageElements:
  void ElementAt(const gfx::PointF& at, ElementAtCallback callback) override;
  void ElementFor(int32_t ref, ElementForCallback callback) override;
  void Watch(mojo::PendingAssociatedReceiver<mojom::PageElementsWatch> watch,
             mojo::PendingAssociatedRemote<mojom::PageElementsWatcher> watcher)
      override;

 private:
  explicit PageElementsAgent(content::RenderFrame* frame);

  void Bind(mojo::PendingAssociatedReceiver<mojom::PageElements> receiver);

  void WatchClosed();

  // Made on the first ask, since most frames are never asked.
  PageElementReader& Reader();

  // Each ask gets a fresh pipe, so several can wait at once.
  mojo::AssociatedReceiverSet<mojom::PageElements> receivers_;
  std::unique_ptr<PageElementReader> reader_;
  std::unique_ptr<PageElementWatch> watch_;
  base::WeakPtrFactory<PageElementsAgent> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_PAGE_ELEMENTS_AGENT_H_
