// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/renderer/page_elements_agent.h"

#include <cstdint>
#include <memory>
#include <utility>

#include "base/functional/bind.h"
#include "components/domicile/renderer/page_element_reader.h"
#include "components/domicile/renderer/page_element_watch.h"
#include "content/public/renderer/render_frame.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_registry.h"
#include "third_party/blink/public/web/web_element.h"
#include "third_party/blink/public/web/web_local_frame.h"

namespace domicile {

// static
void PageElementsAgent::Attach(content::RenderFrame* frame) {
  new PageElementsAgent(frame);
}

PageElementsAgent::PageElementsAgent(content::RenderFrame* frame)
    : content::RenderFrameObserver(frame) {
  frame->GetAssociatedInterfaceRegistry()->AddInterface<mojom::PageElements>(
      base::BindRepeating(&PageElementsAgent::Bind,
                          weak_factory_.GetWeakPtr()));
}

PageElementsAgent::~PageElementsAgent() = default;

void PageElementsAgent::Bind(
    mojo::PendingAssociatedReceiver<mojom::PageElements> receiver) {
  receivers_.Add(this, std::move(receiver));
}

void PageElementsAgent::OnDestruct() {
  delete this;
}

void PageElementsAgent::ElementAt(const gfx::PointF& at,
                                  ElementAtCallback callback) {
  const blink::WebElement element = Reader().At(at);
  std::move(callback).Run(element.IsNull() ? nullptr
                                           : Reader().Describe(element));
}

void PageElementsAgent::ElementFor(int32_t ref, ElementForCallback callback) {
  const blink::WebElement element = Reader().For(ref);
  std::move(callback).Run(element.IsNull() ? nullptr
                                           : Reader().Describe(element));
}

void PageElementsAgent::Watch(
    mojo::PendingAssociatedReceiver<mojom::PageElementsWatch> watch,
    mojo::PendingAssociatedRemote<mojom::PageElementsWatcher> watcher) {
  watch_ = std::make_unique<PageElementWatch>(
      *render_frame()->GetWebFrame(), Reader(), std::move(watch),
      std::move(watcher),
      // The watch is this agent's, so it runs this only while the agent lives.
      base::BindOnce(&PageElementsAgent::WatchClosed, base::Unretained(this)));
}

void PageElementsAgent::WatchClosed() {
  watch_.reset();
}

PageElementReader& PageElementsAgent::Reader() {
  if (!reader_) {
    reader_ =
        std::make_unique<PageElementReader>(*render_frame()->GetWebFrame());
  }
  return *reader_;
}

}  // namespace domicile
