// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/renderer/page_element_watch.h"

#include <cstdint>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/time/time.h"
#include "components/domicile/renderer/page_element_reader.h"
#include "third_party/blink/public/web/web_element.h"
#include "third_party/blink/public/web/web_local_frame.h"
#include "ui/gfx/geometry/rect_f.h"

namespace domicile {
namespace {

// The least time between two looks: a frame of a 60 Hz display.
constexpr base::TimeDelta kBetweenLooks = base::Milliseconds(16);

}  // namespace

PageElementWatch::PageElementWatch(
    blink::WebLocalFrame& frame,
    PageElementReader& reader,
    mojo::PendingAssociatedReceiver<mojom::PageElementsWatch> watch,
    mojo::PendingAssociatedRemote<mojom::PageElementsWatcher> watcher,
    base::OnceClosure closed)
    : reader_(reader),
      receiver_(this, std::move(watch)),
      watcher_(std::move(watcher)),
      drawn_(frame,
             base::BindRepeating(&PageElementWatch::LookSoon,
                                 base::Unretained(this))) {
  receiver_.set_disconnect_handler(std::move(closed));
}

PageElementWatch::~PageElementWatch() = default;

void PageElementWatch::PointTo(const std::optional<gfx::PointF>& at) {
  at_ = at;
  LookSoon();
}

void PageElementWatch::Outline(const std::vector<int32_t>& refs,
                               const std::string& selector) {
  refs_ = refs;
  selector_ = selector;
  LookSoon();
}

void PageElementWatch::LookSoon() {
  if (!look_.IsRunning()) {
    look_.Start(FROM_HERE, kBetweenLooks,
                base::BindOnce(&PageElementWatch::Look,
                               base::Unretained(this)));
  }
}

void PageElementWatch::Look() {
  LookUnderPointer();
  LookAtOutlines();
}

void PageElementWatch::LookUnderPointer() {
  const blink::WebElement element =
      at_.has_value() ? reader_->At(*at_) : blink::WebElement();
  if (element.IsNull()) {
    if (pointed_) {
      pointed_.reset();
      watcher_->Pointed(nullptr);
    }
    return;
  }
  const mojom::PointedElementPtr before = pointed_.Clone();
  if (!RefreshBoxes(element.GetDomNodeId())) {
    pointed_ = reader_->Describe(element);
  }
  if (!pointed_.Equals(before)) {
    watcher_->Pointed(pointed_.Clone());
  }
}

bool PageElementWatch::RefreshBoxes(int32_t ref) {
  if (!pointed_ || pointed_->element->ref != ref) {
    return false;
  }
  const auto refresh = [this](mojom::PageElement& read) {
    const blink::WebElement element = reader_->For(read.ref);
    if (element.IsNull()) {
      return false;
    }
    read.box = reader_->BoxOf(element);
    return true;
  };
  if (!refresh(*pointed_->element)) {
    return false;
  }
  for (const mojom::PageElementPtr& around : pointed_->ancestors) {
    if (!refresh(*around)) {
      return false;
    }
  }
  return true;
}

void PageElementWatch::LookAtOutlines() {
  mojom::PageOutlinesPtr now = reader_->Outline(refs_, selector_);
  if (!now.Equals(outlined_)) {
    outlined_ = std::move(now);
    watcher_->Outlined(outlined_.Clone());
  }
}

}  // namespace domicile
