// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_focus_owner.h"

#include <algorithm>
#include <iterator>
#include <utility>

#include "base/check.h"
#include "base/logging.h"
#include "components/domicile/browser/desk_serial.h"

namespace domicile {

DeskFocusOwner::DeskFocusOwner(Client& client,
                               ShortcutRegistry& registry,
                               bool locked)
    : client_(client), registry_(registry), locked_(locked) {
  desk_.SetLocked(locked);
}

DeskFocusOwner::~DeskFocusOwner() = default;

void DeskFocusOwner::SetLocked(bool locked, base::TimeTicks now) {
  if (locked != locked_) {
    lock_changed_ = now;
  }
  locked_ = locked;
  desk_.SetLocked(locked);
  Moved();
}

void DeskFocusOwner::Requested(const std::string& window,
                               DeskFocus::Serial serial) {
  reloading_ = false;
  desk_.Request(window, serial);
  Pump();
}

void DeskFocusOwner::PressedPageClosed(DeskFocus::Serial press) {
  desk_.PressedPageClosed(press);
}

void DeskFocusOwner::CompositorFocused(const std::string& window) {
  heard_ = window;
  if (auto sent = std::ranges::find(unechoed_, window);
      sent != unechoed_.end()) {
    unechoed_.erase(unechoed_.begin(), std::next(sent));
    // Sends of the same window after it change nothing when the compositor
    // reads them, so no word of them comes.
    while (!unechoed_.empty() && unechoed_.front() == window) {
      unechoed_.pop_front();
    }
    // A move of its own can come between a send and its word. The word of
    // the newest send says where the keyboard is now; if the desk gave the
    // keys elsewhere since, the compositor hears so.
    if (unechoed_.empty()) {
      compositor_now_ = window;
      Moved();
    }
    return;
  }
  // It says so as a page binds too. No move, so nothing for a later press to
  // wait behind.
  if (window == compositor_now_) {
    return;
  }
  compositor_now_ = window;
  desk_.CompositorFocused(window);
  Pump();
}

void DeskFocusOwner::Closed(const std::string& window) {
  desk_.WindowClosed(window);
  inhibiting_.erase(window);
  if (heard_ == window) {
    heard_.clear();
  }
  const bool waited = !unechoed_.empty();
  std::erase(unechoed_, window);
  if (compositor_now_ == window) {
    compositor_now_.clear();
  }
  // The send it waited on is gone with the window, so the last word is where
  // the compositor's keyboard is.
  if (waited && unechoed_.empty()) {
    compositor_now_ = heard_;
  }
  Moved();
}

void DeskFocusOwner::Inhibits(const std::string& window, bool inhibits) {
  if (inhibits) {
    inhibiting_.insert(window);
  } else {
    inhibiting_.erase(window);
  }
  TellInhibits();
}

void DeskFocusOwner::CompositorReplaced() {
  desk_.CompositorReplaced();
  unechoed_.clear();
  compositor_now_.clear();
  heard_.clear();
  Moved();
}

void DeskFocusOwner::ChannelBound() {
  told_inhibits_ = KeyWindowInhibits();
  client_->TellInhibits(told_inhibits_);
}

void DeskFocusOwner::LeftPage(const std::string& window) {
  if (reloading_) {
    return;
  }
  desk_.WindowLeftPage(window);
  Moved();
}

void DeskFocusOwner::ShellEvent(DeskFocus::Serial serial) {
  if (!silent_) {
    desk_.ShellEvent(serial);
  }
}

DeskFocus::Serial DeskFocusOwner::ChordClaimed() {
  return HoldAfterKey();
}

// The key went from Send or straight from content, so every key DeskFocus let
// go after it is still in `gated_`: they wait behind it too.
DeskFocus::Serial DeskFocusOwner::HoldAfterKey() {
  const DeskFocus::Serial serial = DeskSerial::Current();
  if (silent_) {
    return serial;
  }
  desk_.KeyEvent(serial, gated_);
  gated_.clear();
  return serial;
}

void DeskFocusOwner::EventHandled(DeskFocus::Serial serial) {
  ShellAnswered();
  desk_.EventHandled(serial);
  if (!sending_ && !marking_) {
    Pump();
  }
}

void DeskFocusOwner::EventOverdue(DeskFocus::Serial serial) {
  if (!desk_.EventWaits(serial)) {
    return;
  }
  LOG(WARNING) << "domicile: the shell did not handle event " << serial
               << " in time";
  ShellOverdue();
}

void DeskFocusOwner::ShellAnswered() {
  silent_ = false;
}

void DeskFocusOwner::ShellOverdue() {
  silent_ = true;
  SettleShell();
  InputSettled();
}

DeskFocus::Serial DeskFocusOwner::PressStarted() {
  const DeskFocus::Serial serial = desk_.PressStarted();
  unsettled_.push_back(serial);
  DeskSerial::Set(serial);
  return serial;
}

uint64_t DeskFocusOwner::PressLanded(DeskFocus::Serial press,
                                     DeskFocus::Landed where,
                                     base::OnceClosure focus) {
  CHECK(std::ranges::find(unsettled_, press) != unsettled_.end());
  CHECK(focuses_.emplace(press, std::move(focus)).second);
  // The shell's renderer reads the number as the press's serial, and asks for
  // the keys with it.
  uint64_t number = 0;
  if (where == DeskFocus::Landed::kShell) {
    number = press;
    answering_.emplace(number, DeskFocus::ShellAnswer());
  }
  desk_.PressLanded(press, where);
  if (number != 0 && silent_) {
    answering_.erase(number);
    desk_.PressAnswered(press, DeskFocus::ShellAnswer());
  }
  landing_ = true;
  Pump();
  landing_ = false;
  return number;
}

void DeskFocusOwner::PressFinished() {
  if (!after_landing_.has_value()) {
    return;
  }
  const DeskFocus::KeyId key = *after_landing_;
  after_landing_.reset();
  Release(key);
  Pump();
}

void DeskFocusOwner::PressAnswered(uint64_t press,
                                   bool takes,
                                   const std::string& window) {
  ShellAnswered();
  // Content reports answers only for the numbers it was given.
  if (auto found = answering_.find(press); found != answering_.end()) {
    found->second = DeskFocus::ShellAnswer{.takes = takes, .window = window};
  }
}

// Acks can come out of order, a mouse press's and a touch's; DeskFocus
// settles the presses in the order they started.
void DeskFocusOwner::PressAcked(uint64_t press) {
  auto found = answering_.find(press);
  if (found == answering_.end()) {
    return;
  }
  DeskFocus::ShellAnswer answer = std::move(found->second);
  answering_.erase(found);
  desk_.PressAnswered(press, std::move(answer));
  Pump();
}

void DeskFocusOwner::PressOverdue(uint64_t press) {
  if (!answering_.contains(press)) {
    return;
  }
  LOG(WARNING) << "domicile: the shell did not answer press " << press
               << " in time";
  ShellOverdue();
}

bool DeskFocusOwner::KeyMustWait() {
  const DeskFocus::KeyId key = desk_.Stamp();
  DeskSerial::Set(key);
  const bool free = desk_.Key(key);
  // While input is pending, a press in it is not numbered yet: the key waits
  // in `gated_` for it, and InputSettled holds it behind the mark.
  if (free && gated_.empty() && !InputPending()) {
    if (HoldForShellMark({key})) {
      waiting_key_ = key;
      waiting_key_free_ = false;
      waiting_for_mark_ = true;
      return true;
    }
    return false;
  }
  waiting_key_ = key;
  waiting_key_free_ = free;
  return true;
}

// The shell may answer pointer input it handled, a hover, by asking for the
// keys. The ask reaches the owner before the shell's mark after that input,
// so `keys` wait behind the mark and the ask goes first (DeskFocus::Request).
bool DeskFocusOwner::HoldForShellMark(
    const std::deque<DeskFocus::KeyId>& keys) {
  if (!client_->ShellInputUnmarked()) {
    return false;
  }
  const DeskFocus::Serial mark = desk_.Stamp();
  // Still asked, as its answer ends the silence.
  if (silent_) {
    client_->MarkShellKey(mark);
    return false;
  }
  desk_.KeyEvent(mark, keys);
  marking_ = true;
  client_->MarkShellKey(mark);
  marking_ = false;
  return true;
}

void DeskFocusOwner::HoldKey(base::OnceClosure send) {
  CHECK(waiting_key_.has_value());
  // The focus guards read this line: it proves a key raced a press.
  VLOG(1) << "domicile: key " << *waiting_key_
          << " waits for a press to settle";
  held_.emplace(*waiting_key_, std::move(send));
  if (waiting_key_free_) {
    gated_.push_back(*waiting_key_);
  }
  waiting_key_.reset();
  // A mark the shell said while the key was still on its way.
  if (waiting_for_mark_) {
    waiting_for_mark_ = false;
    Pump();
  }
}

bool DeskFocusOwner::TakeKey(const KeyEvent& event) {
  // A character follows its raw press at once, and goes where it went.
  // Another page may have the keys since: the character was not for it. One
  // no press came before, as DevTools can send, goes where the keys go.
  if (event.kind == KeyEvent::Kind::kChar) {
    const uint64_t target = PageTarget();
    return char_taken_ || event.time < lock_changed_ ||
           (char_target_ != 0 && char_target_ != target);
  }
  const Modifiers& held = event.modifiers.held;
  registry_->SetModifiers(held);
  const bool pressed = event.kind == KeyEvent::Kind::kPress;
  if (pressed && event.time < lock_changed_) {
    char_taken_ = true;
    return true;
  }
  if (event.evdev == 0) {
    if (pressed) {
      char_taken_ = false;
      char_target_ = PageTarget();
    }
    return false;
  }
  const Chord chord{event.evdev, held.alt, held.ctrl, held.shift, held.meta};
  const WindowKeys::Key key{
      .keycode = event.evdev,
      .pressed = pressed,
      .repeat = event.repeat,
      .modifier = event.modifier,
  };
  const std::string window = desk_.KeyWindow();
  // The compositor drops a key sent for a client while the desk is locked, so
  // the lock screen keeps the keys. A window should not have the keyboard
  // there at all, so say so.
  if (locked_ && pressed && !compositor_now_.empty()) {
    LOG(ERROR) << "domicile: the desk is locked but window \""
               << compositor_now_
               << "\" has the keyboard; the key stays on the page";
  }
  // The desktop's chords come before the window, as a Wayland compositor runs
  // its bindings before the client, unless the window inhibits them: then
  // only a chord grabbed `whileInhibited` does. Matched as
  // WebViewGuest::PreHandleKeyboardEvent matches a guest's keys.
  const bool claimed = pressed && !key.repeat && !window.empty() &&
                       registry_->Press(chord, client_->ShellPage(),
                                        inhibiting_.contains(window));
  const WindowKeys::Decision decision = keys_.Decide(key, window, claimed);
  if (decision.route != WindowKeys::Route::kPage && !pressed) {
    registry_->Release(chord, key.modifier, client_->ShellPage());
  }
  if (decision.route == WindowKeys::Route::kWindow) {
    // A modifier pressed while a page had the keys never reached the
    // compositor, so a key says those held. A modifier's own press says what
    // it does to the others by itself, and a release follows its press.
    client_->SendKey(decision.window, key.keycode, pressed, decision.delivered,
                     pressed && !key.modifier ? std::optional(event.modifiers)
                                              : std::nullopt);
  } else if (decision.route == WindowKeys::Route::kPage && !pressed &&
             key.modifier && !window.empty()) {
    // A key typed since may have had the compositor hold this one for the
    // window.
    client_->SendKey(window, key.keycode, /*down=*/false, /*delivered=*/false,
                     event.modifiers);
  }
  bool taken = decision.route != WindowKeys::Route::kPage;
  uint64_t target = 0;
  // A release or a repeat goes to the document that heard the press, as a
  // window's does. One the focus left heard of that as a blur, so it goes
  // nowhere. So does one whose press no document heard: a window's key that
  // FocusLeft let go when a page click took Aura's focus from the shell.
  if (!taken) {
    target = PageTarget();
    if (pressed && !key.repeat) {
      page_keys_[key.keycode] = target;
    } else {
      auto down = page_keys_.find(key.keycode);
      taken = down == page_keys_.end() || down->second != target;
      if (!pressed && down != page_keys_.end()) {
        page_keys_.erase(down);
      }
      // No document hears it, but the shell may hold a chord it lets go of: a
      // chord pressed in a page whose answer moved the focus here.
      if (taken && !pressed) {
        registry_->Release(chord, key.modifier, client_->ShellPage());
      }
    }
  }
  if (pressed) {
    char_taken_ = taken;
    char_target_ = target;
  }
  // The shell's document may answer the key by moving the focus, as a chord
  // it claimed: the keys after it go where its answer sends them.
  if (pressed && !taken && target == client_->ShellKeyTarget()) {
    client_->MarkShellKey(HoldAfterKey());
  }
  return taken;
}

bool DeskFocusOwner::TakeText(base::TimeTicks typed) {
  if (typed < lock_changed_ || !desk_.KeyWindow().empty()) {
    return true;
  }
  PageTarget();
  return false;
}

// With no document focused, the shell's hears the key. At a locked desk only
// the shell's may: a page the shell's script focused just before it heard of
// the lock must not hear the passphrase.
uint64_t DeskFocusOwner::PageTarget() {
  const uint64_t shell = client_->ShellKeyTarget();
  const uint64_t target = client_->KeyTarget();
  if (target == 0 || target == shell) {
    return shell;
  }
  if (locked_) {
    client_->FocusShell();
    return shell;
  }
  return target;
}

void DeskFocusOwner::InputSettled() {
  if (gated_.empty() || InputPending()) {
    return;
  }
  if (HoldForShellMark(gated_)) {
    gated_.clear();
    return;
  }
  // A key sent lets content's pointer events after it go, which can fill the
  // browser's queues again.
  while (!gated_.empty() && !InputPending()) {
    const DeskFocus::KeyId key = gated_.front();
    gated_.pop_front();
    Send(key);
  }
  Pump();
}

void DeskFocusOwner::AnswersGone() {
  silent_ = false;
  SettleShell();
}

void DeskFocusOwner::SettleShell() {
  std::vector<uint64_t> waiting;
  for (const auto& [number, answer] : answering_) {
    waiting.push_back(number);
  }
  for (uint64_t number : waiting) {
    PressAcked(number);
  }
  desk_.EventsGone();
  Pump();
}

void DeskFocusOwner::FocusLeft() {
  LetGo();
  for (const auto& [key, send] : held_) {
    left_behind_.insert(key);
  }
}

void DeskFocusOwner::LetGo() {
  for (const auto& [keycode, window] : keys_.LetGo()) {
    client_->SendKey(window, keycode, /*down=*/false, /*delivered=*/false,
                     std::nullopt);
  }
  registry_->SetModifiers(Modifiers());
}

bool DeskFocusOwner::InputPending() {
  return !silent_ && client_->InputPending();
}

void DeskFocusOwner::SeeGuest() {
  const uint64_t target = client_->KeyTarget();
  desk_.GuestFocused(target != 0 && target != client_->ShellKeyTarget());
}

void DeskFocusOwner::Moved() {
  TellCompositor();
  TellInhibits();
  TellWindowHasKeys();
}

void DeskFocusOwner::TellWindowHasKeys() {
  const bool has = !desk_.KeyWindow().empty();
  if (has != told_window_has_keys_) {
    told_window_has_keys_ = has;
    client_->TellWindowHasKeys(has);
  }
}

bool DeskFocusOwner::KeyWindowInhibits() const {
  const std::string& window = desk_.KeyWindow();
  return !window.empty() && inhibiting_.contains(window);
}

void DeskFocusOwner::TellInhibits() {
  const bool inhibits = KeyWindowInhibits();
  if (inhibits == told_inhibits_) {
    return;
  }
  told_inhibits_ = inhibits;
  client_->TellInhibits(inhibits);
}

// The only sender of focus_app and focus_chrome for a press or an ask, so a
// press on an <app> and the shell's asks for its window are one message. A
// page that has the keys takes the compositor's keyboard back to the shell.
// Nothing while a move the compositor made on its own waits its turn: that
// move is newer than this step, and its own turn decides.
void DeskFocusOwner::TellCompositor() {
  const std::string& window = desk_.KeyWindow();
  if (desk_.CompositorMoveWaits() || window == compositor_now_) {
    return;
  }
  compositor_now_ = window;
  // The compositor tells of a send to a window it no longer has, or of one
  // a page of another monitor overtook, never: keep only the newest few.
  constexpr size_t kUnechoed = 8;
  if (unechoed_.size() == kUnechoed) {
    unechoed_.pop_front();
  }
  unechoed_.push_back(window);
  client_->SendFocus(window);
}

// The shell hears a refused ask, and its keys stay where the owner put them.
// A granted one moved the keys, which TellCompositor sends.
void DeskFocusOwner::Answer(const DeskFocus::Grant& grant) {
  if (!grant.granted) {
    client_->TellFocusRefused(grant.window);
  }
}

void DeskFocusOwner::Pump() {
  while (!after_landing_.has_value() && gated_.empty()) {
    SeeGuest();
    const std::optional<DeskFocus::Step> step = desk_.Next();
    if (!step.has_value()) {
      return;
    }
    switch (step->kind) {
      case DeskFocus::Step::Kind::kPress: {
        CHECK(!unsettled_.empty());
        auto found = focuses_.find(unsettled_.front());
        unsettled_.pop_front();
        CHECK(found != focuses_.end());
        base::OnceClosure focus = std::move(found->second);
        focuses_.erase(found);
        if (step->focuses) {
          reloading_ = false;
          std::move(focus).Run();
        }
        Moved();
        break;
      }
      case DeskFocus::Step::Kind::kGrant:
        Answer(step->grant);
        Moved();
        break;
      case DeskFocus::Step::Kind::kCompositor:
        reloading_ = false;
        Moved();
        break;
      case DeskFocus::Step::Kind::kKey:
        // A press still landing goes to its widget after PressLanded
        // returns: a key it released must not reach that renderer first.
        if (landing_) {
          after_landing_ = step->key;
          return;
        }
        Release(step->key);
        break;
    }
  }
}

void DeskFocusOwner::Release(DeskFocus::KeyId key) {
  if (gated_.empty() && !InputPending()) {
    if (!HoldForShellMark({key})) {
      Send(key);
    }
    return;
  }
  gated_.push_back(key);
}

// Content routes the key at once, in TakeKey, so it sees the focus as this
// step left it. A chord it matches reaches the shell with the key's own
// serial, not that of a press numbered while it waited.
void DeskFocusOwner::Send(DeskFocus::KeyId key) {
  auto found = held_.find(key);
  CHECK(found != held_.end());
  base::OnceClosure send = std::move(found->second);
  held_.erase(found);
  const uint64_t newest = DeskSerial::Current();
  DeskSerial::Set(key);
  sending_ = true;
  std::move(send).Run();
  sending_ = false;
  // Sending the key can start the press queued behind it.
  DeskSerial::Set(std::max(newest, DeskSerial::Current()));
  if (left_behind_.erase(key)) {
    LetGo();
  }
}

}  // namespace domicile
