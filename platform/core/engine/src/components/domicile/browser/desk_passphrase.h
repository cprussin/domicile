// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_DESK_PASSPHRASE_H_
#define COMPONENTS_DOMICILE_BROWSER_DESK_PASSPHRASE_H_

#include <stddef.h>
#include <stdint.h>

#include <optional>
#include <set>
#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/synchronization/lock.h"
#include "base/thread_annotations.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"

namespace ui {
class KeyEvent;
}  // namespace ui

namespace domicile {

// The passphrase typed at a locked desk.
//
// The shell draws the lock screen, but its page never gets what is typed.
// While the desk is locked, `Take` is asked about each key before aura, an
// input method or a page sees it. A page hears only how many keys typed
// something and whether they are being checked. See docs/LOCK.md.
//
// A shell can choose the layout, so which keys the page may have goes by their
// place on the keyboard: only those that type nothing and pick no character.
//
// `Take` also takes Ctrl+Alt+Delete, locked or not, and asks the compositor to
// lock. No page hears it, so a page that only draws a lock screen cannot fake
// what it does: every key after it is kept as at a locked desk, until the
// compositor says it could not lock.
//
// Keys arrive on the UI thread and everything else on a `ControlChannel`'s IO
// thread, hence the lock. Callers wrap callbacks with `base::BindPostTask`:
// they run on the thread that changed something, and never under the lock.
class DeskPassphrase {
 public:
  // What a page may know of what is typed.
  struct Typed {
    // One for each press of a key that writes, whatever the layout made of it.
    size_t length = 0;
    // Offered to the compositor, which has not answered yet.
    bool checking = false;

    friend bool operator==(const Typed&, const Typed&) = default;
  };

  // How a control channel reaches the compositor and its page.
  struct Channel {
    Channel();
    Channel(const Channel&);
    Channel& operator=(const Channel&);
    ~Channel();

    // Offers a passphrase to the compositor.
    base::RepeatingCallback<void(const std::string&)> offer;
    // Asks the compositor to lock the desk and to answer with the number.
    base::RepeatingCallback<void(uint32_t)> lock;
    // Tells the page what is typed.
    base::RepeatingCallback<void(Typed)> changed;
  };

  // Handle for removing a channel. Never zero.
  using ChannelId = uint64_t;

  // The process-wide one. Tests build their own instead.
  static DeskPassphrase& Get();

  DeskPassphrase();
  DeskPassphrase(const DeskPassphrase&) = delete;
  DeskPassphrase& operator=(const DeskPassphrase&) = delete;
  ~DeskPassphrase();

  ChannelId AddChannel(Channel channel);
  void RemoveChannel(ChannelId channel);

  // What is typed now, for a page that has just connected.
  Typed Now() const;

  // The compositor told `channel` whether the desk is locked. It is while any
  // channel says so. A repeat of `true` is also how the compositor refuses a
  // passphrase.
  void SetLocked(ChannelId channel, bool locked);

  // The compositor answered ask number `ask` to lock.
  void Answered(ChannelId channel, uint32_t ask, bool locked);

  // `channel` has a new compositor, which never heard an ask still unanswered.
  void AskAgain(ChannelId channel);

  // Whether keys are kept: the desk is locked, or was asked to lock and has not
  // answered.
  bool Taking() const;

  // Offers what is typed, on the first channel. Offers it empty too, for an
  // account with no password. Nothing while the desk is open or a passphrase is
  // being checked.
  void Offer();

  // A page offered a passphrase of its own, from an on-screen keyboard it
  // draws, so what is typed is forgotten and a check has started.
  void PageOffered();

  // Whether the key is the desk's, and must go no further. What is typed is
  // forgotten after half a minute without another key, so nobody finds it at a
  // desk left locked.
  [[nodiscard]] bool Take(const ui::KeyEvent& event);

 private:
  struct Registered {
    ChannelId id = 0;
    Channel channel;
    // What the compositor last told it.
    std::optional<bool> locked;
  };

  // A key pressed for the passphrase.
  struct Pressed {
    ui::DomKey key;
    // Whether the page counts it.
    bool shown = false;
  };

  // Callbacks to run once the lock is let go.
  using Calls = std::vector<base::OnceClosure>;

  // For Ctrl+Alt+Delete.
  void AskForTheLock(Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  // `Take` for a key press while keys are kept.
  bool TakePress(const ui::KeyEvent& event, Calls& calls)
      EXCLUSIVE_LOCKS_REQUIRED(lock_);
  // `Offer`, for a caller that holds the lock.
  void OfferTyped(Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  void Type(Pressed pressed, Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  void Erase(Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  void Forget(Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  // Forgets what is typed unless a key came after press number `press`.
  void ForgetSince(uint64_t press);
  // `channel`, or null once it is gone.
  Registered* Find(ChannelId channel) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  // Reads `locked_` from what the channels were told.
  void Recount(Calls& calls) EXCLUSIVE_LOCKS_REQUIRED(lock_);
  bool Kept() const EXCLUSIVE_LOCKS_REQUIRED(lock_);
  // Whether a Ctrl and an Alt are down.
  bool ChordHeld() const EXCLUSIVE_LOCKS_REQUIRED(lock_);
  Typed State() const EXCLUSIVE_LOCKS_REQUIRED(lock_);
  void TellThePages(Calls& calls) const EXCLUSIVE_LOCKS_REQUIRED(lock_);

  mutable base::Lock lock_;
  ChannelId next_id_ GUARDED_BY(lock_) = 1;
  std::vector<Registered> channels_ GUARDED_BY(lock_);
  bool locked_ GUARDED_BY(lock_) = false;
  // The number of the ask to lock that is not answered yet.
  std::optional<uint32_t> asked_ GUARDED_BY(lock_);
  uint32_t last_ask_ GUARDED_BY(lock_) = 0;
  // In the order they were pressed.
  std::vector<Pressed> typed_ GUARDED_BY(lock_);
  // Counts the presses while keys are kept.
  uint64_t presses_ GUARDED_BY(lock_) = 0;
  // The length of the passphrase being checked, if one is.
  std::optional<size_t> checking_ GUARDED_BY(lock_);
  // Keys whose press was taken. Their repeats and release are too, even after
  // the desk opens.
  std::set<ui::DomCode> held_ GUARDED_BY(lock_);
  // The modifier keys down, by their place. A layout can leave them out of an
  // event's flags.
  std::set<ui::DomCode> modifiers_ GUARDED_BY(lock_);
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_DESK_PASSPHRASE_H_
