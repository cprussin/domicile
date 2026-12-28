// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_targets.h"

#include <cstddef>
#include <memory>
#include <utility>

#include "base/functional/bind.h"
#include "base/memory/self_deleting.h"
#include "base/memory/weak_ptr.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_split.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "components/domicile/mojom/page_targets.mojom.h"
#include "content/public/browser/document_user_data.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/weak_document_ptr.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_provider.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/input/web_pointer_properties.h"
#include "ui/events/base_event_utils.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/geometry/size_f.h"

namespace domicile {

namespace {

// How long a frame has to answer. An answer takes a few milliseconds; the
// person is waiting for the labels, so a busy ad does not hold them up.
constexpr base::TimeDelta kAnswersWithin = base::Milliseconds(500);

// `point` in `view`, in the page `page` draws.
gfx::PointF InPage(content::RenderWidgetHostView& page,
                   content::RenderWidgetHostView& view,
                   const gfx::PointF& point) {
  return page.TransformRootPointToViewCoordSpace(
      view.TransformPointToRootCoordSpaceF(point));
}

// The most targets a listing holds. A page's renderer says how many it has,
// and the shell draws a label for each.
constexpr size_t kMostTargets = 2000;

// The number a ref names a document by, which goes with the document.
class DocumentNumber final : public content::DocumentUserData<DocumentNumber> {
 public:
  ~DocumentNumber() override = default;

  int32_t value() const { return value_; }

 private:
  explicit DocumentNumber(content::RenderFrameHost* frame)
      : content::DocumentUserData<DocumentNumber>(frame) {}

  friend DocumentUserData;
  DOCUMENT_USER_DATA_KEY_DECL();

  static int32_t Next() {
    static int32_t last = 0;
    last += 1;
    return last;
  }

  const int32_t value_ = Next();
};

DOCUMENT_USER_DATA_KEY_IMPL(DocumentNumber);

// One ListTargets: asks every frame at once and answers when all have, or in
// kAnswersWithin with what came. Deletes itself then.
class Listing final : public base::SelfDeleting {
 public:
  Listing(content::RenderFrameHost& main_frame,
          MayReadFrame may,
          mojom::BrowserWindows::HintTargetsCallback callback,
          base::SelfDeletingPassKey key)
      : base::SelfDeleting(key),
        main_frame_(main_frame.GetGlobalId()),
        callback_(std::move(callback)) {
    main_frame.ForEachRenderFrameHost([this,
                                       &may](content::RenderFrameHost* frame) {
      if (frame->IsRenderFrameLive() && may(*frame)) {
        asked_.push_back(std::make_unique<Asked>());
        asked_.back()->document = frame->GetWeakDocumentPtr();
        asked_.back()->number =
            DocumentNumber::GetOrCreateForCurrentDocument(frame)->value();
        frame->GetRemoteAssociatedInterfaces()->GetInterface(
            &asked_.back()->page);
      }
    });
    waiting_ = asked_.size();
  }
  Listing(const Listing&) = delete;
  Listing& operator=(const Listing&) = delete;

  // Not in the constructor: with no frame to ask, this answers and deletes.
  void Start() {
    if (waiting_ == 0) {
      Finish();
      return;
    }
    late_.Start(FROM_HERE, kAnswersWithin,
                base::BindOnce(&Listing::Finish, base::Unretained(this)));
    for (std::unique_ptr<Asked>& asked : asked_) {
      // The pipes are this object's, so neither callback outlives it.
      asked->page.set_disconnect_handler(
          base::BindOnce(&Listing::Answered, base::Unretained(this),
                         asked.get(), std::vector<mojom::PageTargetPtr>()));
      asked->page->List(base::BindOnce(&Listing::Answered,
                                       base::Unretained(this), asked.get()));
    }
  }

 private:
  struct Asked {
    content::WeakDocumentPtr document;
    int32_t number;
    mojo::AssociatedRemote<mojom::PageTargets> page;
    std::vector<mojom::PageTargetPtr> targets;
    bool answered = false;
  };

  ~Listing() = default;

  void Answered(Asked* asked, std::vector<mojom::PageTargetPtr> targets) {
    // A frame that answered can still go before the others have.
    if (asked->answered) {
      return;
    }
    asked->answered = true;
    asked->targets = std::move(targets);
    waiting_ -= 1;
    if (waiting_ == 0) {
      Finish();
    }
  }

  void Finish() {
    std::vector<mojom::HintTargetPtr> all;
    content::RenderFrameHost* main_frame =
        content::RenderFrameHost::FromID(main_frame_);
    content::RenderWidgetHostView* page =
        main_frame == nullptr ? nullptr : main_frame->GetView();
    if (page != nullptr) {
      for (const std::unique_ptr<Asked>& asked : asked_) {
        content::RenderFrameHost* frame =
            asked->document.AsRenderFrameHostIfValid();
        content::RenderWidgetHostView* view =
            frame == nullptr ? nullptr : frame->GetView();
        if (view != nullptr) {
          Add(*page, *view, *asked, all);
        }
      }
    }
    std::move(callback_).Run(std::move(all));
    delete this;
  }

  // Adds `asked`'s targets to `all`, with their boxes in the page rather than
  // in the frame's own widget. Leaves out one an iframe draws past the page's
  // edge.
  static void Add(content::RenderWidgetHostView& page,
                  content::RenderWidgetHostView& view,
                  const Asked& asked,
                  std::vector<mojom::HintTargetPtr>& all) {
    const gfx::RectF shown(gfx::SizeF(page.GetViewBounds().size()));
    for (const mojom::PageTargetPtr& target : asked.targets) {
      if (all.size() == kMostTargets) {
        return;
      }
      gfx::RectF box =
          &view == &page ? target->box
                         : gfx::BoundingRect(
                               InPage(page, view, target->box.origin()),
                               InPage(page, view, target->box.bottom_right()));
      box.Intersect(shown);
      if (!box.IsEmpty()) {
        all.push_back(mojom::HintTarget::New(
            RefOf({.document = asked.number, .node = target->node}), box,
            target->link));
      }
    }
  }

  const content::GlobalRenderFrameHostId main_frame_;
  mojom::BrowserWindows::HintTargetsCallback callback_;
  std::vector<std::unique_ptr<Asked>> asked_;
  size_t waiting_ = 0;
  base::OneShotTimer late_;
};

// One PressTarget: asks the element's frame where it is now and presses there.
// Deletes itself once it answers.
class Pressing final : public base::SelfDeleting {
 public:
  Pressing(content::RenderFrameHost& frame,
           int32_t node,
           bool new_window,
           mojom::BrowserWindows::PressTargetCallback callback,
           base::SelfDeletingPassKey key)
      : base::SelfDeleting(key),
        document_(frame.GetWeakDocumentPtr()),
        new_window_(new_window),
        callback_(std::move(callback)) {
    frame.GetRemoteAssociatedInterfaces()->GetInterface(&page_);
    // A page that comes back to life later is not pressed by surprise.
    late_.Start(FROM_HERE, kAnswersWithin,
                base::BindOnce(&Pressing::Pointed, base::Unretained(this),
                               std::nullopt));
    // The pipe is this object's, so neither callback outlives it.
    page_.set_disconnect_handler(base::BindOnce(
        &Pressing::Pointed, base::Unretained(this), std::nullopt));
    page_->PointOn(node,
                   base::BindOnce(&Pressing::Pointed, base::Unretained(this)));
  }
  Pressing(const Pressing&) = delete;
  Pressing& operator=(const Pressing&) = delete;

 private:
  ~Pressing() = default;

  void Pointed(const std::optional<gfx::PointF>& point) {
    std::move(callback_).Run(point.has_value() && Press(*point));
    delete this;
  }

  // Sent to the frame's own widget, so an iframe of another site hears it
  // without the desk's hit test finding the way to it.
  bool Press(const gfx::PointF& point) {
    content::RenderFrameHost* frame = document_.AsRenderFrameHostIfValid();
    content::RenderWidgetHostView* view =
        frame == nullptr ? nullptr : frame->GetView();
    if (view == nullptr) {
      return false;
    }
    content::RenderWidgetHost* widget = view->GetRenderWidgetHost();
    for (const blink::WebMouseEvent& event : PressAt(
             point, view->GetViewBounds().OffsetFromOrigin(), new_window_)) {
      widget->ForwardMouseEvent(event);
    }
    return true;
  }

  const content::WeakDocumentPtr document_;
  const bool new_window_;
  mojom::BrowserWindows::PressTargetCallback callback_;
  mojo::AssociatedRemote<mojom::PageTargets> page_;
  base::OneShotTimer late_;
};

// A document's number or a DOMNodeId as RefOf writes one: both start at 1.
std::optional<int32_t> IdFrom(std::string_view text) {
  int32_t id = 0;
  return base::StringToInt(text, &id) && id > 0 &&
                 base::NumberToString(id) == text
             ? std::make_optional(id)
             : std::nullopt;
}

}  // namespace

std::string RefOf(const TargetElement& element) {
  return base::StrCat({base::NumberToString(element.document), ":",
                       base::NumberToString(element.node)});
}

std::optional<TargetElement> ElementFor(std::string_view ref) {
  const std::vector<std::string_view> parts = base::SplitStringPiece(
      ref, ":", base::KEEP_WHITESPACE, base::SPLIT_WANT_ALL);
  if (parts.size() != 2) {
    return std::nullopt;
  }
  const std::optional<int32_t> document = IdFrom(parts.front());
  const std::optional<int32_t> node = IdFrom(parts.back());
  if (!document.has_value() || !node.has_value()) {
    return std::nullopt;
  }
  return TargetElement{.document = *document, .node = *node};
}

std::vector<blink::WebMouseEvent> PressAt(const gfx::PointF& point,
                                          const gfx::Vector2d& on_screen,
                                          bool new_window) {
  using Button = blink::WebPointerProperties::Button;
  using Type = blink::WebInputEvent::Type;
  // With Shift, as Chrome opens a link in front.
  const int held = new_window ? blink::WebInputEvent::kControlKey |
                                    blink::WebInputEvent::kShiftKey
                              : blink::WebInputEvent::kNoModifiers;
  const auto event = [&](Type type, Button button, int clicks, int modifiers) {
    return blink::WebMouseEvent(type, point, point + gfx::Vector2dF(on_screen),
                                button, clicks, modifiers,
                                ui::EventTimeForNow());
  };
  return {event(Type::kMouseMove, Button::kNoButton, 0, held),
          event(Type::kMouseDown, Button::kLeft, 1,
                held | blink::WebInputEvent::kLeftButtonDown),
          event(Type::kMouseUp, Button::kLeft, 1, held)};
}

void ListTargets(content::RenderFrameHost& main_frame,
                 MayReadFrame may,
                 mojom::BrowserWindows::HintTargetsCallback callback) {
  base::MakeSelfDeleting<Listing>(main_frame, may, std::move(callback))
      ->Start();
}

void PressTarget(content::RenderFrameHost& main_frame,
                 MayReadFrame may,
                 std::string_view ref,
                 bool new_window,
                 mojom::BrowserWindows::PressTargetCallback callback) {
  const std::optional<TargetElement> element = ElementFor(ref);
  content::RenderFrameHost* found = nullptr;
  if (element.has_value()) {
    main_frame.ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
      const DocumentNumber* number =
          DocumentNumber::GetForCurrentDocument(frame);
      if (number != nullptr && number->value() == element->document) {
        found = frame;
      }
    });
  }
  if (found == nullptr || !found->IsRenderFrameLive() || !may(*found)) {
    std::move(callback).Run(false);
    return;
  }
  base::MakeSelfDeleting<Pressing>(*found, element->node, new_window,
                                   std::move(callback));
}

}  // namespace domicile
