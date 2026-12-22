// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_RENDERER_PAGE_TARGETS_AGENT_H_
#define COMPONENTS_DOMICILE_RENDERER_PAGE_TARGETS_AGENT_H_

#include <cstdint>

#include "base/memory/weak_ptr.h"
#include "components/domicile/mojom/page_targets.mojom.h"
#include "content/public/renderer/render_frame_observer.h"
#include "mojo/public/cpp/bindings/associated_receiver_set.h"

namespace domicile {

// The links and controls a frame shows, as mojom::PageTargets says. An element
// is one when a selector for links, form controls and ARIA widgets matches it,
// in the document or in a shadow tree, and a hit test at one of its points
// lands on it. Every frame has one.
class PageTargetsAgent final : public content::RenderFrameObserver,
                               public mojom::PageTargets {
 public:
  // Gives `frame` one. The frame owns it.
  static void Attach(content::RenderFrame* frame);

  PageTargetsAgent(const PageTargetsAgent&) = delete;
  PageTargetsAgent& operator=(const PageTargetsAgent&) = delete;
  ~PageTargetsAgent() override;

  // content::RenderFrameObserver:
  void OnDestruct() override;

  // mojom::PageTargets:
  void List(ListCallback callback) override;
  void PointOn(int32_t node, PointOnCallback callback) override;

 private:
  explicit PageTargetsAgent(content::RenderFrame* frame);

  void Bind(mojo::PendingAssociatedReceiver<mojom::PageTargets> receiver);

  // Each ask gets a fresh pipe, so several can wait at once.
  mojo::AssociatedReceiverSet<mojom::PageTargets> receivers_;
  base::WeakPtrFactory<PageTargetsAgent> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_RENDERER_PAGE_TARGETS_AGENT_H_
