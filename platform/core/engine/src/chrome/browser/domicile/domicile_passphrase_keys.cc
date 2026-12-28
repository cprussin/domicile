// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_passphrase_keys.h"

#include <memory>

#include "base/no_destructor.h"
#include "components/domicile/browser/desk_passphrase.h"
#include "content/public/browser/browser_thread.h"
#include "ui/aura/env.h"
#include "ui/aura/env_observer.h"
#include "ui/aura/window_tree_host.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/event_dispatcher.h"
#include "ui/events/event_rewriter.h"
#include "ui/events/event_source.h"

namespace domicile {
namespace {

// The modifiers that say which characters of a passphrase are capitals or
// symbols. A key the page may have carries them, and so does a pointer event.
constexpr int kPicksTheCharacter = ui::EF_SHIFT_DOWN | ui::EF_ALTGR_DOWN |
                                   ui::EF_MOD3_DOWN | ui::EF_CAPS_LOCK_ON |
                                   ui::EF_NUM_LOCK_ON;

// A rewriter on every window's event source. An aura event handler would be too
// late: an input method hears a key first.
class PassphraseKeys : public ui::EventRewriter, public aura::EnvObserver {
 public:
  PassphraseKeys() {
    aura::Env* env = aura::Env::GetInstance();
    env->AddObserver(this);
    for (aura::WindowTreeHost* host : env->window_tree_hosts()) {
      OnHostInitialized(host);
    }
  }

  // ui::EventRewriter:
  ui::EventDispatchDetails RewriteEvent(
      const ui::Event& event,
      const Continuation continuation) override {
    DeskPassphrase& passphrase = DeskPassphrase::Get();
    if (event.IsKeyEvent() && passphrase.Take(*event.AsKeyEvent())) {
      return DiscardEvent(continuation);
    }
    // Shift stays on a key, for Shift+Tab: a key that reaches the page is no
    // part of the passphrase.
    const int hidden = event.IsKeyEvent()
                           ? kPicksTheCharacter & ~ui::EF_SHIFT_DOWN
                           : kPicksTheCharacter;
    if ((event.flags() & hidden) != 0 && passphrase.Taking()) {
      std::unique_ptr<ui::Event> bare = event.Clone();
      bare->SetFlags(event.flags() & ~hidden);
      return SendEvent(continuation, bare.get());
    }
    return SendEvent(continuation, &event);
  }
  // Pointer events go on as they are, their target included.
  bool SupportsNonRootLocation() const override { return true; }

  // aura::EnvObserver:
  void OnHostInitialized(aura::WindowTreeHost* host) override {
    host->GetEventSource()->AddEventRewriter(this);
  }
};

}  // namespace

void StartPassphraseKeys() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  // Lives for the life of the browser.
  static base::NoDestructor<PassphraseKeys> keys;
}

}  // namespace domicile
