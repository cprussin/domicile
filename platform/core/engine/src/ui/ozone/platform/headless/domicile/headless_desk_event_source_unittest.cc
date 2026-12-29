// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "ui/ozone/platform/headless/domicile/headless_desk_event_source.h"

#include <string>
#include <vector>

#include "base/functional/bind.h"
#include "base/memory/raw_ref.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/events/platform/platform_event_observer.h"
#include "ui/events/platform_event.h"

namespace ui {
namespace {

// Notes what it sees around an event, as `UserActivityDetector` does.
class Observer : public PlatformEventObserver {
 public:
  explicit Observer(std::vector<std::string>* saw) : saw_(*saw) {}

  void WillProcessEvent(const PlatformEvent& event) override {
    saw_->push_back("will");
  }
  void DidProcessEvent(const PlatformEvent& event) override {
    saw_->push_back("did");
  }
  void PlatformEventSourceDestroying() override {}

 private:
  const raw_ref<std::vector<std::string>> saw_;
};

TEST(HeadlessDeskEventSourceTest, ObserversHearTheEventItDelivers) {
  std::vector<std::string> saw;
  HeadlessDeskEventSource source(base::BindRepeating(
      [](std::vector<std::string>* saw, Event* event) {
        saw->push_back(event->GetName());
      },
      &saw));
  Observer observer(&saw);
  source.AddPlatformEventObserver(&observer);
  KeyEvent key(EventType::kKeyPressed, VKEY_A, DomCode::US_A, EF_NONE);

  source.Send(&key);
  source.RemovePlatformEventObserver(&observer);

  EXPECT_EQ(saw,
            (std::vector<std::string>{"will", key.GetName(), "did"}));
}

}  // namespace
}  // namespace ui
