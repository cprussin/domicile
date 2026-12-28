// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef UI_OZONE_PLATFORM_HEADLESS_DOMICILE_HEADLESS_DESK_EVENT_SOURCE_H_
#define UI_OZONE_PLATFORM_HEADLESS_DOMICILE_HEADLESS_DESK_EVENT_SOURCE_H_

#include <stdint.h>

#include "base/functional/callback.h"
#include "ui/events/platform/platform_event_dispatcher.h"
#include "ui/events/platform/platform_event_source.h"
#include "ui/events/platform_event.h"

namespace ui {

class Event;

// The platform's event source on a headless desk, which its emulated input
// goes through as a device's events go through evdev's. Whatever observes the
// source hears that input: `UserActivityDetector` does, for the idle clock.
class HeadlessDeskEventSource : public PlatformEventSource,
                                public PlatformEventDispatcher {
 public:
  // Takes each event the source is sent.
  using Deliver = base::RepeatingCallback<void(Event*)>;

  explicit HeadlessDeskEventSource(Deliver deliver);

  HeadlessDeskEventSource(const HeadlessDeskEventSource&) = delete;
  HeadlessDeskEventSource& operator=(const HeadlessDeskEventSource&) = delete;

  ~HeadlessDeskEventSource() override;

  void Send(Event* event);

  // PlatformEventDispatcher:
  bool CanDispatchEvent(const PlatformEvent& event) override;
  uint32_t DispatchEvent(const PlatformEvent& event) override;

 private:
  // Beside the dispatcher's, which would hide it.
  using PlatformEventSource::DispatchEvent;

  const Deliver deliver_;
};

}  // namespace ui

#endif  // UI_OZONE_PLATFORM_HEADLESS_DOMICILE_HEADLESS_DESK_EVENT_SOURCE_H_
