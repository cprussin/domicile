// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_passphrase.h"

#include <algorithm>
#include <utility>

#include "base/functional/bind.h"
#include "base/location.h"
#include "base/no_destructor.h"
#include "base/strings/utf_string_conversion_utils.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "base/time/time.h"
#include "ui/base/ime/character_composer.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/events/types/event_type.h"

namespace domicile {

namespace {

// The most keys kept. Linux-PAM takes 512 bytes at most, and a key held down at
// a locked desk repeats for as long as it is held.
constexpr size_t kLongest = 512;

// How long what is typed waits for another key.
constexpr base::TimeDelta kForgottenAfter = base::Seconds(30);

// What a key is for, by its place on the keyboard.
enum class Place {
  // Moves, or does something outside the passphrase. The page may have it.
  kPage,
  // Enter, Escape and Backspace.
  kEditing,
  // Letters, digits and symbols.
  kWriting,
  // Everything else. Most are modifiers, and a page that heard one would know
  // which characters are capitals or symbols.
  kHidden,
};

Place PlaceOf(ui::DomCode code) {
  switch (code) {
    case ui::DomCode::ENTER:
    case ui::DomCode::NUMPAD_ENTER:
    case ui::DomCode::ESCAPE:
    case ui::DomCode::BACKSPACE:
      return Place::kEditing;
    case ui::DomCode::TAB:
    case ui::DomCode::PRINT_SCREEN:
    case ui::DomCode::PAUSE:
    case ui::DomCode::INSERT:
    case ui::DomCode::HOME:
    case ui::DomCode::PAGE_UP:
    case ui::DomCode::DEL:
    case ui::DomCode::END:
    case ui::DomCode::PAGE_DOWN:
    case ui::DomCode::ARROW_RIGHT:
    case ui::DomCode::ARROW_LEFT:
    case ui::DomCode::ARROW_DOWN:
    case ui::DomCode::ARROW_UP:
    case ui::DomCode::CONTEXT_MENU:
    case ui::DomCode::POWER:
    case ui::DomCode::SLEEP:
    case ui::DomCode::WAKE_UP:
    case ui::DomCode::MICROPHONE_MUTE_TOGGLE:
    case ui::DomCode::VOLUME_MUTE:
    case ui::DomCode::VOLUME_UP:
    case ui::DomCode::VOLUME_DOWN:
      return Place::kPage;
    case ui::DomCode::INTL_BACKSLASH:
    case ui::DomCode::NUMPAD_EQUAL:
    case ui::DomCode::NUMPAD_COMMA:
    case ui::DomCode::INTL_RO:
    case ui::DomCode::INTL_YEN:
      return Place::kWriting;
    default:
      break;
  }
  // `DomCode` numbers are USB usages, in the keyboard's order.
  const auto within = [code](ui::DomCode first, ui::DomCode last) {
    return code >= first && code <= last;
  };
  if (within(ui::DomCode::US_A, ui::DomCode::DIGIT0) ||
      within(ui::DomCode::SPACE, ui::DomCode::SLASH) ||
      within(ui::DomCode::NUMPAD_DIVIDE, ui::DomCode::NUMPAD_DECIMAL)) {
    return Place::kWriting;
  }
  // From BRIGHTNESS_UP on is the consumer page: media, brightness, launchers.
  if (within(ui::DomCode::F1, ui::DomCode::F12) ||
      within(ui::DomCode::F13, ui::DomCode::F24) ||
      code >= ui::DomCode::BRIGHTNESS_UP) {
    return Place::kPage;
  }
  return Place::kHidden;
}

// Whether the layout has the key write something, now or with the next.
bool Writes(ui::DomKey key) {
  return key.IsDeadKey() || key.IsComposeKey() ||
         (key.IsCharacter() && key.ToCharacter() >= ' ' &&
          key != ui::DomKey::DEL);
}

bool IsModifier(ui::DomCode code) {
  switch (code) {
    case ui::DomCode::CONTROL_LEFT:
    case ui::DomCode::CONTROL_RIGHT:
    case ui::DomCode::ALT_LEFT:
    case ui::DomCode::ALT_RIGHT:
    case ui::DomCode::META_LEFT:
    case ui::DomCode::META_RIGHT:
    case ui::DomCode::CAPS_LOCK:
      return true;
    default:
      return false;
  }
}

ui::KeyEvent PressOf(ui::DomKey key) {
  return ui::KeyEvent(ui::EventType::kKeyPressed, ui::VKEY_UNKNOWN,
                      ui::DomCode::NONE, ui::EF_NONE, key, base::TimeTicks());
}

// Runs what was queued under the lock, once it is let go.
void RunAll(std::vector<base::OnceClosure> calls) {
  for (base::OnceClosure& call : calls) {
    std::move(call).Run();
  }
}

}  // namespace

DeskPassphrase::Channel::Channel() = default;
DeskPassphrase::Channel::Channel(const Channel&) = default;
DeskPassphrase::Channel& DeskPassphrase::Channel::operator=(const Channel&) =
    default;
DeskPassphrase::Channel::~Channel() = default;

// static
DeskPassphrase& DeskPassphrase::Get() {
  static base::NoDestructor<DeskPassphrase> passphrase;
  return *passphrase;
}

DeskPassphrase::DeskPassphrase() = default;
DeskPassphrase::~DeskPassphrase() = default;

DeskPassphrase::ChannelId DeskPassphrase::AddChannel(Channel channel) {
  ChannelId id = 0;
  {
    base::AutoLock held(lock_);
    id = next_id_++;
    channels_.push_back({id, std::move(channel)});
  }
  AskAgain(id);
  return id;
}

void DeskPassphrase::RemoveChannel(ChannelId channel) {
  Calls calls;
  {
    base::AutoLock held(lock_);
    std::erase_if(channels_, [channel](const Registered& registered) {
      return registered.id == channel;
    });
    Recount(calls);
  }
  RunAll(std::move(calls));
}

DeskPassphrase::Typed DeskPassphrase::Now() const {
  base::AutoLock held(lock_);
  return State();
}

void DeskPassphrase::SetLocked(ChannelId channel, bool locked) {
  Calls calls;
  {
    base::AutoLock held(lock_);
    if (Registered* registered = Find(channel)) {
      // Told `false` last, it hears that the desk locked rather than an answer.
      // Told nothing, it is a page that has just connected, and an answer may
      // have gone to the page it replaced.
      const bool answers = locked && registered->locked.value_or(true);
      registered->locked = locked;
      Recount(calls);
      if (answers && checking_) {
        Forget(calls);
      }
    }
  }
  RunAll(std::move(calls));
}

void DeskPassphrase::Answered(ChannelId channel, uint32_t ask, bool locked) {
  Calls calls;
  {
    base::AutoLock held(lock_);
    Registered* registered = Find(channel);
    if (registered && asked_ == ask) {
      registered->locked = locked;
      Recount(calls);
      asked_.reset();
      if (!locked_) {
        Forget(calls);
      }
    }
  }
  RunAll(std::move(calls));
}

void DeskPassphrase::AskAgain(ChannelId channel) {
  Calls calls;
  {
    base::AutoLock held(lock_);
    if (const Registered* registered = Find(channel); registered && asked_) {
      calls.push_back(base::BindOnce(registered->channel.lock, *asked_));
    }
  }
  RunAll(std::move(calls));
}

bool DeskPassphrase::Taking() const {
  base::AutoLock held(lock_);
  return Kept();
}

void DeskPassphrase::Offer() {
  Calls calls;
  {
    base::AutoLock held(lock_);
    if (locked_ && !checking_) {
      OfferTyped(calls);
    }
  }
  RunAll(std::move(calls));
}

void DeskPassphrase::PageOffered() {
  Calls calls;
  {
    base::AutoLock held(lock_);
    if (locked_ && !checking_) {
      Forget(calls);
      checking_ = 0;
      TellThePages(calls);
    }
  }
  RunAll(std::move(calls));
}

bool DeskPassphrase::Take(const ui::KeyEvent& event) {
  Calls calls;
  bool taken = false;
  {
    base::AutoLock held(lock_);
    const ui::DomCode code = event.code();
    if (event.type() == ui::EventType::kKeyReleased) {
      modifiers_.erase(code);
      taken = held_.erase(code) > 0;
    } else {
      if (IsModifier(code)) {
        modifiers_.insert(code);
      }
      if (ChordHeld() &&
          (code == ui::DomCode::DEL || code == ui::DomCode::NUMPAD_DECIMAL)) {
        if (!event.is_repeat()) {
          held_.insert(code);
          AskForTheLock(calls);
        }
        taken = true;
      } else if (Kept()) {
        taken = TakePress(event, calls);
        ++presses_;
        if (!typed_.empty()) {
          base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
              FROM_HERE,
              // Unretained: `Get`'s lives as long as the process.
              base::BindOnce(&DeskPassphrase::ForgetSince,
                             base::Unretained(this), presses_),
              kForgottenAfter);
        }
      } else {
        taken = event.is_repeat() && held_.contains(code);
      }
    }
  }
  RunAll(std::move(calls));
  return taken;
}

void DeskPassphrase::AskForTheLock(Calls& calls) {
  // A browser that never had a channel has no desk to lock, and nothing would
  // answer.
  if (next_id_ > 1) {
    asked_ = ++last_ask_;
  }
  // Every channel, so no one page's can keep the desk from locking. The
  // compositor locks once.
  for (const Registered& registered : channels_) {
    calls.push_back(base::BindOnce(registered.channel.lock, last_ask_));
  }
  // A check too. If its answer is lost, this is the way out.
  Forget(calls);
}

bool DeskPassphrase::TakePress(const ui::KeyEvent& event, Calls& calls) {
  const ui::DomCode code = event.code();
  const ui::DomKey key = event.GetDomKey();
  Place place = PlaceOf(code);
  if (place == Place::kPage || place == Place::kEditing) {
    if (Writes(key)) {
      place = Place::kWriting;
    } else if (place == Place::kPage) {
      return false;
    }
  }
  // With nothing typed, Enter and Escape are the page's: they press a button or
  // close a panel on the lock screen.
  if (place == Place::kEditing && State() == Typed() && !event.is_repeat() &&
      (key == ui::DomKey::ENTER || key == ui::DomKey::ESCAPE)) {
    return false;
  }
  // Held since before keys were kept. Its press went to the desk, so it types
  // nothing here.
  if (event.is_repeat() && !held_.contains(code)) {
    return true;
  }
  held_.insert(code);
  if (checking_) {
    return true;
  }
  // The key as well as the flag: a layout can set the flag with any key, and
  // the page would see a key that types stop doing so.
  const auto down = [this](ui::DomCode left, ui::DomCode right)
                        EXCLUSIVE_LOCKS_REQUIRED(lock_) {
    return modifiers_.contains(left) || modifiers_.contains(right);
  };
  const bool command = (event.flags() & ui::EF_COMMAND_DOWN) != 0 &&
                       down(ui::DomCode::META_LEFT, ui::DomCode::META_RIGHT);
  // Caps Lock is often a Ctrl.
  const bool control =
      (event.flags() & ui::EF_CONTROL_DOWN) != 0 &&
      (down(ui::DomCode::CONTROL_LEFT, ui::DomCode::CONTROL_RIGHT) ||
       modifiers_.contains(ui::DomCode::CAPS_LOCK));
  if (command) {
    return true;
  }
  if (place == Place::kWriting) {
    if (!control) {
      Type({.key = key, .shown = true}, calls);
    } else if (key == ui::DomKey::FromCharacter('u')) {
      Forget(calls);
    }
  } else if (Writes(key)) {
    // A compose key, or a modifier the layout has write.
    Type({.key = key, .shown = false}, calls);
  } else if (place == Place::kEditing || code == ui::DomCode::CAPS_LOCK) {
    if (key == ui::DomKey::ESCAPE ||
        (key == ui::DomKey::BACKSPACE && control)) {
      Forget(calls);
    } else if (key == ui::DomKey::BACKSPACE) {
      Erase(calls);
    } else if (key == ui::DomKey::ENTER && !event.is_repeat()) {
      OfferTyped(calls);
    }
  }
  return true;
}

void DeskPassphrase::OfferTyped(Calls& calls) {
  // With no page there is no way to the compositor. What is typed waits for
  // one.
  if (channels_.empty()) {
    return;
  }
  std::string passphrase;
  // Combines dead keys and the compose key, as an input method would.
  ui::CharacterComposer composer;
  for (const Pressed& pressed : typed_) {
    if (Writes(pressed.key)) {
      if (composer.FilterKeyPress(PressOf(pressed.key))) {
        passphrase += base::UTF16ToUTF8(composer.composed_character());
      } else if (pressed.key.IsCharacter()) {
        base::WriteUnicodeCharacter(pressed.key.ToCharacter(), &passphrase);
      }
    }
  }
  const size_t length = State().length;
  calls.push_back(base::BindOnce(channels_.front().channel.offer, passphrase));
  typed_.clear();
  checking_ = length;
  TellThePages(calls);
}

void DeskPassphrase::Type(Pressed pressed, Calls& calls) {
  if (typed_.size() < kLongest) {
    typed_.push_back(pressed);
    if (pressed.shown) {
      TellThePages(calls);
    }
  }
}

void DeskPassphrase::Erase(Calls& calls) {
  const auto drop_hidden = [this]() EXCLUSIVE_LOCKS_REQUIRED(lock_) {
    while (!typed_.empty() && !typed_.back().shown) {
      typed_.pop_back();
    }
  };
  // A compose key ahead of the erased one goes with it, or it would combine
  // with the next.
  drop_hidden();
  if (!typed_.empty()) {
    typed_.pop_back();
    drop_hidden();
    TellThePages(calls);
  }
}

void DeskPassphrase::Forget(Calls& calls) {
  const Typed before = State();
  typed_.clear();
  checking_.reset();
  if (State() != before) {
    TellThePages(calls);
  }
}

void DeskPassphrase::ForgetSince(uint64_t press) {
  Calls calls;
  {
    base::AutoLock held(lock_);
    if (press == presses_ && !checking_) {
      Forget(calls);
    }
  }
  RunAll(std::move(calls));
}

DeskPassphrase::Registered* DeskPassphrase::Find(ChannelId channel) {
  const auto found = std::ranges::find(channels_, channel, &Registered::id);
  return found == channels_.end() ? nullptr : &*found;
}

void DeskPassphrase::Recount(Calls& calls) {
  bool heard = false;
  bool locked = false;
  for (const Registered& registered : channels_) {
    heard = heard || registered.locked.has_value();
    locked = locked || registered.locked.value_or(false);
  }
  // With no channel told anything, the desk is as it was: a reload does not
  // open it.
  if (!heard || locked == locked_) {
    return;
  }
  locked_ = locked;
  // What was typed since the ask is for the lock it brings. A check from before
  // it opened the desk, and is over.
  if (!asked_ || (!locked && checking_)) {
    Forget(calls);
  }
}

bool DeskPassphrase::Kept() const {
  return locked_ || asked_.has_value();
}

bool DeskPassphrase::ChordHeld() const {
  return (modifiers_.contains(ui::DomCode::CONTROL_LEFT) ||
          modifiers_.contains(ui::DomCode::CONTROL_RIGHT)) &&
         (modifiers_.contains(ui::DomCode::ALT_LEFT) ||
          modifiers_.contains(ui::DomCode::ALT_RIGHT));
}

DeskPassphrase::Typed DeskPassphrase::State() const {
  const size_t shown = std::ranges::count_if(
      typed_, [](const Pressed& pressed) { return pressed.shown; });
  return Typed{.length = checking_.value_or(shown),
               .checking = checking_.has_value()};
}

void DeskPassphrase::TellThePages(Calls& calls) const {
  for (const Registered& registered : channels_) {
    calls.push_back(base::BindOnce(registered.channel.changed, State()));
  }
}

}  // namespace domicile
