// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "third_party/blink/public/web/web_domicile_drawn_watch.h"

#include <utility>

#include "base/functional/callback.h"
#include "third_party/blink/public/web/web_local_frame.h"
#include "third_party/blink/renderer/core/frame/local_frame.h"
#include "third_party/blink/renderer/core/frame/local_frame_view.h"
#include "third_party/blink/renderer/core/frame/web_local_frame_impl.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/heap/member.h"

namespace blink {

// Held by its WebDomicileDrawnWatch; the view holds it weakly.
class DomicileDrawnObserver final
    : public GarbageCollected<DomicileDrawnObserver>,
      public LocalFrameView::LifecycleNotificationObserver {
 public:
  DomicileDrawnObserver(LocalFrameView& view, base::RepeatingClosure drawn)
      : view_(view), drawn_(std::move(drawn)) {
    view_->RegisterForLifecycleNotifications(this);
  }

  void Stop() {
    view_->UnregisterFromLifecycleNotifications(this);
    drawn_.Reset();
  }

  // LocalFrameView::LifecycleNotificationObserver:
  void DidFinishPostLifecycleSteps(const LocalFrameView&) override {
    if (drawn_) {
      drawn_.Run();
    }
  }

  void Trace(Visitor* visitor) const override {
    visitor->Trace(view_);
    LifecycleNotificationObserver::Trace(visitor);
  }

 private:
  const Member<LocalFrameView> view_;
  base::RepeatingClosure drawn_;
};

WebDomicileDrawnWatch::WebDomicileDrawnWatch(WebLocalFrame& frame,
                                             base::RepeatingClosure drawn)
    : observer_(MakeGarbageCollected<DomicileDrawnObserver>(
          *To<WebLocalFrameImpl>(frame).GetFrame()->View(),
          std::move(drawn))) {}

WebDomicileDrawnWatch::~WebDomicileDrawnWatch() {
  observer_->Stop();
  observer_.Reset();
}

}  // namespace blink
