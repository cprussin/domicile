// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/ozone/platform/headless/domicile/headless_desk_event_source.h"

#include <utility>

namespace ui {

HeadlessDeskEventSource::HeadlessDeskEventSource(Deliver deliver)
    : deliver_(std::move(deliver)) {
  AddPlatformEventDispatcher(this);
}

HeadlessDeskEventSource::~HeadlessDeskEventSource() {
  RemovePlatformEventDispatcher(this);
}

void HeadlessDeskEventSource::Send(Event* event) {
  PlatformEventSource::DispatchEvent(event);
}

bool HeadlessDeskEventSource::CanDispatchEvent(const PlatformEvent& event) {
  return true;
}

uint32_t HeadlessDeskEventSource::DispatchEvent(const PlatformEvent& event) {
  deliver_.Run(event);
  return POST_DISPATCH_STOP_PROPAGATION;
}

}  // namespace ui
