// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_element_picker.h"

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/functional/function_ref.h"
#include "components/domicile/browser/page_elements.h"
#include "content/public/browser/page.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/weak_document_ptr.h"
#include "content/public/browser/web_contents.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "mojo/public/cpp/bindings/message.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_provider.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "ui/base/cursor/cursor.h"
#include "ui/base/cursor/mojom/cursor_type.mojom-shared.h"

namespace domicile {
namespace {

using ElementAnswer = base::OnceCallback<void(mojom::PointedElementPtr)>;

// Has `ask` ask `frame`'s page, and runs `read` once: with the answer, or
// unanswered when the page goes first.
void Read(content::RenderFrameHost& frame,
          PageElementRead read,
          base::FunctionRef<void(mojom::PageElements&, ElementAnswer)> ask) {
  if (!frame.IsRenderFrameLive()) {
    std::move(read).Run(false, nullptr);
    return;
  }
  auto page = std::make_unique<mojo::AssociatedRemote<mojom::PageElements>>();
  frame.GetRemoteAssociatedInterfaces()->GetInterface(page.get());
  mojom::PageElements& elements = *page->get();
  // The answer owns the pipe, which drops the answer when it closes.
  ask(elements,
      base::BindOnce(
          [](std::unique_ptr<mojo::AssociatedRemote<mojom::PageElements>>,
             const content::WeakDocumentPtr& document, PageElementRead read,
             mojom::PointedElementPtr element) {
            // The frame went to another page first, which may be the one that
            // answered. The shell may not be allowed to read that one.
            if (document.AsRenderFrameHostIfValid() == nullptr) {
              std::move(read).Run(false, nullptr);
              return;
            }
            if (element && !IsAllowed(*element)) {
              mojo::ReportBadMessage(kPageElementsNotAllowed);
              std::move(read).Run(false, nullptr);
              return;
            }
            std::move(read).Run(true, std::move(element));
          },
          std::move(page), frame.GetWeakDocumentPtr(),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(
              std::move(read), false, mojom::PointedElementPtr())));
}

}  // namespace

void ReadElementAt(content::RenderFrameHost& frame,
                   const gfx::PointF& at,
                   PageElementRead read) {
  Read(frame, std::move(read),
       [&at](mojom::PageElements& page, ElementAnswer answer) {
         page.ElementAt(at, std::move(answer));
       });
}

void ReadElementFor(content::RenderFrameHost& frame,
                    int32_t ref,
                    PageElementRead read) {
  Read(frame, std::move(read),
       [ref](mojom::PageElements& page, ElementAnswer answer) {
         page.ElementFor(ref, std::move(answer));
       });
}

PageElementPicker::PageElementPicker(content::WebContents& contents,
                                     Listener& listener)
    : content::WebContentsObserver(&contents),
      listener_(listener),
      // The listener outlives both.
      hovers_(base::BindRepeating(&Listener::PickHoverChanged,
                                  base::Unretained(&listener))),
      outlines_(base::BindRepeating(&Listener::OutlinesChanged,
                                    base::Unretained(&listener))) {}

PageElementPicker::~PageElementPicker() {
  ReleaseMouse();
}

void PageElementPicker::Start() {
  if (!picking_) {
    picking_ = true;
    TakeMouse();
    UpdateWatch();
  }
}

void PageElementPicker::Stop() {
  if (picking_) {
    picking_ = false;
    picks_.InvalidateWeakPtrs();
    ReleaseMouse();
    PointTo(std::nullopt);
    ClearHover();
    UpdateWatch();
  }
}

void PageElementPicker::Outline(const std::vector<int32_t>& refs,
                                const std::string& selector) {
  refs_ = refs;
  selector_ = selector;
  // A watch opened here is told as it opens.
  const bool watching = watch_.is_bound();
  UpdateWatch();
  if (watching && watch_.is_bound()) {
    watch_->Outline(refs_, selector_);
  }
  if (!Outlining()) {
    ClearOutlines();
  }
}

bool PageElementPicker::IsFollowing() const {
  return picking_ || Outlining();
}

void PageElementPicker::RenderFrameCreated(content::RenderFrameHost* frame) {
  if (picking_) {
    TakeMouse();
  }
}

void PageElementPicker::RenderFrameHostChanged(
    content::RenderFrameHost* old_host,
    content::RenderFrameHost* new_host) {
  if (picking_) {
    TakeMouse();
  }
}

void PageElementPicker::PrimaryPageChanged(content::Page& page) {
  // The page left may live on in the back/forward cache, and its refs name
  // nothing here.
  Unwatch();
  picks_.InvalidateWeakPtrs();
  refs_.clear();
  if (picking_) {
    TakeMouse();
  }
  UpdateWatch();
}

void PageElementPicker::RenderWidgetHostDestroyed(
    content::RenderWidgetHost* widget) {
  widgets_.RemoveObservation(widget);
  taken_.erase(widget);
}

void PageElementPicker::Pointed(mojom::PointedElementPtr element) {
  if (element && !IsAllowed(*element)) {
    watcher_.ReportBadMessage(kPageElementsNotAllowed);
    return;
  }
  // Sent before the page heard that picking stopped.
  if (picking_) {
    hovering_ = !element.is_null();
    hovers_.Set(std::move(element));
  }
}

void PageElementPicker::Outlined(mojom::PageOutlinesPtr outlines) {
  if (!IsAllowed(*outlines)) {
    watcher_.ReportBadMessage(kPageElementsNotAllowed);
    return;
  }
  // Sent before the page heard that outlining stopped, or unasked.
  if (Outlining()) {
    outlining_ = !outlines->elements.empty() || outlines->total > 0;
    outlines_.Set(std::move(outlines));
  }
}

void PageElementPicker::TakeMouse() {
  web_contents()->GetPrimaryMainFrame()->ForEachRenderFrameHost(
      [this](content::RenderFrameHost* frame) {
        // A frame whose renderer is not up yet comes with RenderFrameCreated.
        if (!frame->IsRenderFrameLive()) {
          return;
        }
        content::RenderWidgetHost* const widget = frame->GetRenderWidgetHost();
        if (taken_.contains(widget)) {
          return;
        }
        const auto callback =
            base::BindRepeating(&PageElementPicker::HandleMouse,
                                base::Unretained(this), widget);
        taken_.emplace(widget, callback);
        widgets_.AddObservation(widget);
        widget->AddMouseEventCallback(callback);
        widget->SetBrowserCursor(ui::mojom::CursorType::kCross);
      });
}

void PageElementPicker::ReleaseMouse() {
  for (const auto& [widget, callback] : taken_) {
    widget->RemoveMouseEventCallback(callback);
    widget->SetBrowserCursor(ui::mojom::CursorType::kPointer);
  }
  widgets_.RemoveAllObservations();
  taken_.clear();
}

bool PageElementPicker::HandleMouse(content::RenderWidgetHost* widget,
                                    const blink::WebMouseEvent& event) {
  content::RenderFrameHost& main = *web_contents()->GetPrimaryMainFrame();
  switch (event.GetType()) {
    case blink::WebInputEvent::Type::kMouseEnter:
    case blink::WebInputEvent::Type::kMouseMove:
      PointTo(InMainFrame(*widget, event.PositionInWidget()));
      break;
    case blink::WebInputEvent::Type::kMouseLeave:
      // Leaving a frame inside the page is entering what is around it.
      if (widget == main.GetRenderWidgetHost()) {
        PointTo(std::nullopt);
      }
      break;
    case blink::WebInputEvent::Type::kMouseDown: {
      const std::optional<gfx::PointF> at =
          InMainFrame(*widget, event.PositionInWidget());
      if (at.has_value() &&
          event.button == blink::WebMouseEvent::Button::kLeft) {
        ReadElementAt(main, *at,
                      base::BindOnce(&PageElementPicker::PickAnswered,
                                     picks_.GetWeakPtr()));
      }
      break;
    }
    default:
      break;
  }
  return true;
}

std::optional<gfx::PointF> PageElementPicker::InMainFrame(
    content::RenderWidgetHost& widget,
    const gfx::PointF& point) const {
  content::RenderWidgetHostView* const main =
      web_contents()->GetPrimaryMainFrame()->GetView();
  content::RenderWidgetHostView* const view = widget.GetView();
  if (main == nullptr || view == nullptr) {
    return std::nullopt;
  }
  return main == view ? point
                      : main->TryTransformRootPointToViewCoordSpace(
                            view->TransformPointToRootCoordSpaceF(point));
}

void PageElementPicker::PointTo(const std::optional<gfx::PointF>& at) {
  if (watch_.is_bound()) {
    watch_->PointTo(at);
  }
}

void PageElementPicker::PickAnswered(bool answered,
                                     mojom::PointedElementPtr element) {
  // Null for a press on nothing, such as below the page's end.
  if (element) {
    listener_->Picked(std::move(element));
  }
}

bool PageElementPicker::Outlining() const {
  return !refs_.empty() || !selector_.empty();
}

void PageElementPicker::UpdateWatch() {
  content::RenderFrameHost& main = *web_contents()->GetPrimaryMainFrame();
  if (!IsFollowing()) {
    Unwatch();
    return;
  }
  if (watch_.is_bound() || !main.IsRenderFrameLive()) {
    return;
  }
  mojo::AssociatedRemote<mojom::PageElements> page;
  main.GetRemoteAssociatedInterfaces()->GetInterface(&page);
  page->Watch(watch_.BindNewEndpointAndPassReceiver(),
              watcher_.BindNewEndpointAndPassRemote());
  // The renderer went. A page that comes back is a new one, which
  // PrimaryPageChanged watches.
  watch_.set_disconnect_handler(
      base::BindOnce(&PageElementPicker::Unwatch, base::Unretained(this)));
  watch_->Outline(refs_, selector_);
}

void PageElementPicker::Unwatch() {
  watch_.reset();
  watcher_.reset();
  ClearHover();
  ClearOutlines();
}

void PageElementPicker::ClearHover() {
  if (hovering_) {
    hovering_ = false;
    hovers_.Set(nullptr);
  }
}

void PageElementPicker::ClearOutlines() {
  if (outlining_) {
    outlining_ = false;
    outlines_.Set(mojom::PageOutlines::New());
  }
}

}  // namespace domicile
