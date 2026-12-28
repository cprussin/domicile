// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/shortcut_registry.h"

#include <linux/input-event-codes.h>

#include <algorithm>
#include <utility>

#include "base/check.h"
#include "base/logging.h"
#include "base/no_destructor.h"

namespace domicile {
namespace {

// Whether `keycode` is from `first` to `last`.
bool IsFrom(uint32_t first, uint32_t last, uint32_t keycode) {
  return first <= keycode && keycode <= last;
}

// Whether evdev key `keycode` is one a layout gives characters.
bool IsTextKey(uint32_t keycode) {
  switch (keycode) {
    case KEY_SPACE:
    case KEY_KPASTERISK:
    case KEY_102ND:
    case KEY_RO:
    case KEY_KPSLASH:
    case KEY_KPEQUAL:
    case KEY_KPPLUSMINUS:
    case KEY_KPCOMMA:
    case KEY_YEN:
    case KEY_KPJPCOMMA:
    case KEY_KPLEFTPAREN:
    case KEY_KPRIGHTPAREN:
      return true;
    default:
      return IsFrom(KEY_1, KEY_EQUAL, keycode) ||
             IsFrom(KEY_Q, KEY_RIGHTBRACE, keycode) ||
             IsFrom(KEY_A, KEY_GRAVE, keycode) ||
             IsFrom(KEY_BACKSLASH, KEY_SLASH, keycode) ||
             IsFrom(KEY_KP7, KEY_KPDOT, keycode);
  }
}

}  // namespace

bool TypesText(const Chord& chord) {
  return !chord.alt && !chord.ctrl && !chord.meta && IsTextKey(chord.keycode);
}

// static
ShortcutRegistry& ShortcutRegistry::Get() {
  static base::NoDestructor<ShortcutRegistry> registry;
  return *registry;
}

ShortcutRegistry::ShortcutRegistry() = default;

ShortcutRegistry::~ShortcutRegistry() = default;

ShortcutRegistry::ChannelId ShortcutRegistry::AddChannel(
    Page page,
    ShortcutCallback on_shortcut,
    ShortcutCallback on_release,
    ModifiersCallback on_modifiers) {
  base::AutoLock held(lock_);
  const ChannelId id = next_id_++;
  channels_.push_back(Channel{id, page, std::move(on_shortcut),
                              std::move(on_release), std::move(on_modifiers)});
  return id;
}

void ShortcutRegistry::RemoveChannel(ChannelId channel) {
  base::AutoLock held(lock_);
  auto found = std::ranges::find(channels_, channel, &Channel::id);
  CHECK(found != channels_.end());
  const bool outgoing = found->outgoing;
  channels_.erase(found);
  if (outgoing) {
    std::erase_if(grabbed_, [channel](const Claim& claim) {
      return claim.channel == channel;
    });
    return;
  }
  std::vector<Claim> kept;
  for (const Claim& claim : grabbed_) {
    const Claim left_over{claim.chord,
                          claim.channel == channel ? kLeftOver : claim.channel,
                          claim.while_inhibited};
    if (std::ranges::find(kept, left_over) == kept.end()) {
      kept.push_back(left_over);
    }
  }
  grabbed_ = std::move(kept);
}

void ShortcutRegistry::ShellChanged() {
  base::AutoLock held(lock_);
  std::erase_if(grabbed_,
                [](const Claim& claim) { return claim.channel == kLeftOver; });
  for (Channel& channel : channels_) {
    channel.outgoing = true;
  }
}

void ShortcutRegistry::Grab(ChannelId channel,
                            const Chord& chord,
                            bool while_inhibited) {
  base::AutoLock held(lock_);
  auto found = std::ranges::find_if(grabbed_, [&](const Claim& claim) {
    return claim.chord == chord && claim.channel == channel;
  });
  if (found == grabbed_.end()) {
    grabbed_.push_back(Claim{chord, channel, while_inhibited});
  } else {
    found->while_inhibited = while_inhibited;
  }
}

void ShortcutRegistry::Ungrab(ChannelId channel, const Chord& chord) {
  base::AutoLock held(lock_);
  std::erase_if(grabbed_, [channel, &chord](const Claim& claim) {
    return claim.chord == chord &&
           (claim.channel == channel || claim.channel == kLeftOver);
  });
}

void ShortcutRegistry::UngrabTyping(ChannelId channel) {
  base::AutoLock held(lock_);
  std::erase_if(grabbed_, [channel](const Claim& claim) {
    return TypesText(claim.chord) &&
           (claim.channel == channel || claim.channel == kLeftOver);
  });
}

bool ShortcutRegistry::Press(const Chord& chord,
                             const Page& page,
                             bool inhibited) {
  // Run callbacks outside the lock, since a callback may re-enter the
  // registry.
  std::vector<ShortcutCallback> tell;
  ClaimedSink claimed;
  {
    base::AutoLock held(lock_);
    if (!IsGrabbed(chord, inhibited)) {
      // A key pressed again was released, wherever that was heard.
      if (taken_ == chord.keycode) {
        taken_.reset();
      }
      return false;
    }
    taken_ = chord.keycode;
    for (const Channel& channel : channels_) {
      if (channel.page == page) {
        tell.push_back(channel.on_shortcut);
      }
    }
    claimed = claimed_;
  }

  // The key is still swallowed, since the claim is process-wide. Warn because
  // nothing handles it.
  LOG_IF(WARNING, tell.empty())
      << "domicile: a claimed chord was pressed in a page with no control "
         "channel; nothing answers it";
  for (const ShortcutCallback& channel : tell) {
    channel.Run(chord);
  }
  if (!tell.empty() && !claimed.is_null()) {
    claimed.Run(page);
  }
  return true;
}

void ShortcutRegistry::SetClaimedSink(ClaimedSink sink) {
  base::AutoLock held(lock_);
  CHECK(claimed_.is_null() || sink.is_null());
  claimed_ = std::move(sink);
}

bool ShortcutRegistry::TakesRepeat(const Chord& chord) {
  base::AutoLock held(lock_);
  return taken_ == chord.keycode || IsGrabbed(chord, /*inhibited=*/false);
}

void ShortcutRegistry::Release(const Chord& chord,
                               bool modifier,
                               const Page& page) {
  std::vector<ShortcutCallback> tell;
  {
    base::AutoLock held(lock_);
    if (taken_ == chord.keycode) {
      taken_.reset();
    }
    if (!LetsGoOfAGrab(chord) && !modifier) {
      return;
    }
    for (const Channel& channel : channels_) {
      if (channel.page == page) {
        tell.push_back(channel.on_release);
      }
    }
  }

  for (const ShortcutCallback& channel : tell) {
    channel.Run(chord);
  }
}

bool ShortcutRegistry::IsGrabbed(const Chord& chord, bool inhibited) const {
  return std::ranges::any_of(grabbed_, [&](const Claim& claim) {
    return claim.chord == chord && (!inhibited || claim.while_inhibited);
  });
}

bool ShortcutRegistry::LetsGoOfAGrab(const Chord& released) const {
  return std::ranges::any_of(grabbed_, [&released](const Claim& claim) {
    const Chord& held = claim.chord;
    return held.keycode == released.keycode && (!held.alt || released.alt) &&
           (!held.ctrl || released.ctrl) && (!held.shift || released.shift) &&
           (!held.meta || released.meta);
  });
}

void ShortcutRegistry::SetModifiers(const Modifiers& modifiers) {
  std::vector<ModifiersCallback> tell;
  {
    base::AutoLock held(lock_);
    if (reported_.has_value() && *reported_ == modifiers) {
      return;
    }
    reported_ = modifiers;
    tell.reserve(channels_.size());
    for (const Channel& channel : channels_) {
      tell.push_back(channel.on_modifiers);
    }
  }

  for (const ModifiersCallback& channel : tell) {
    channel.Run(modifiers);
  }
}

}  // namespace domicile
