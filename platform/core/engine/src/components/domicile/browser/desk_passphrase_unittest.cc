// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/desk_passphrase.h"

#include <stdint.h>

#include <string>
#include <vector>

#include "base/functional/bind.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/events/event.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/events/types/event_type.h"

namespace domicile {
namespace {

using ui::DomCode;
using ui::DomKey;
using Typed = DeskPassphrase::Typed;

ui::KeyEvent Key(ui::EventType type, DomCode code, DomKey key, int flags) {
  return ui::KeyEvent(type, ui::VKEY_UNKNOWN, code, flags, key,
                      base::TimeTicks());
}

// What the compositor and one page were told.
struct Heard {
  std::vector<std::string> offered;
  // The asks to lock.
  std::vector<uint32_t> asks;
  std::vector<Typed> changes;
};

DeskPassphrase::Channel Into(Heard* heard) {
  DeskPassphrase::Channel channel;
  channel.offer = base::BindRepeating(
      [](Heard* heard, const std::string& passphrase) {
        heard->offered.push_back(passphrase);
      },
      base::Unretained(heard));
  channel.lock = base::BindRepeating(
      [](Heard* heard, uint32_t ask) { heard->asks.push_back(ask); },
      base::Unretained(heard));
  channel.changed = base::BindRepeating(
      [](Heard* heard, Typed typed) { heard->changes.push_back(typed); },
      base::Unretained(heard));
  return channel;
}

class DeskPassphraseTest : public testing::Test {
 protected:
  DeskPassphraseTest() : channel_(passphrase_.AddChannel(Into(&heard_))) {
    SetLocked(true);
  }

  void SetLocked(bool locked) { passphrase_.SetLocked(channel_, locked); }

  // The compositor's answer to the last ask to lock.
  void Answer(bool locked) {
    passphrase_.Answered(channel_, heard_.asks.back(), locked);
  }

  bool Press(DomCode code, DomKey key, int flags = ui::EF_NONE) {
    return passphrase_.Take(Key(ui::EventType::kKeyPressed, code, key, flags));
  }

  bool Release(DomCode code, DomKey key, int flags = ui::EF_NONE) {
    return passphrase_.Take(Key(ui::EventType::kKeyReleased, code, key, flags));
  }

  // Presses and releases a key that types `character`. Whether both were
  // taken.
  bool Type(char16_t character, DomCode code = DomCode::US_A) {
    const DomKey key = DomKey::FromCharacter(character);
    const bool pressed = Press(code, key);
    return Release(code, key) && pressed;
  }

  bool Tap(DomCode code, DomKey key, int flags = ui::EF_NONE) {
    const bool pressed = Press(code, key, flags);
    return Release(code, key, flags) && pressed;
  }

  // Presses Ctrl+Alt+Delete and lets go of it.
  bool CtrlAltDelete(int flags = ui::EF_CONTROL_DOWN | ui::EF_ALT_DOWN) {
    Press(DomCode::CONTROL_LEFT, DomKey::CONTROL);
    Press(DomCode::ALT_LEFT, DomKey::ALT);
    const bool taken = Tap(DomCode::DEL, DomKey::DEL, flags);
    Release(DomCode::ALT_LEFT, DomKey::ALT);
    Release(DomCode::CONTROL_LEFT, DomKey::CONTROL);
    return taken;
  }

  bool Enter() { return Tap(DomCode::ENTER, DomKey::ENTER); }

  base::test::TaskEnvironment tasks_{
      base::test::TaskEnvironment::TimeSource::MOCK_TIME};
  DeskPassphrase passphrase_;
  Heard heard_;
  DeskPassphrase::ChannelId channel_;
};

// At an open desk every key is the desk's to route.
TEST_F(DeskPassphraseTest, AnOpenDeskKeepsNoKey) {
  SetLocked(false);

  EXPECT_FALSE(Type('a'));
  EXPECT_FALSE(Enter());
  EXPECT_EQ(passphrase_.Now(), Typed());
  EXPECT_TRUE(heard_.changes.empty());
}

// Half a minute without a key drops what somebody typed and left, but not what
// is being checked.
TEST_F(DeskPassphraseTest, WhatIsLeftTypedIsForgotten) {
  Type('a');
  tasks_.FastForwardBy(base::Seconds(29));
  Type('b');
  tasks_.FastForwardBy(base::Seconds(29));
  EXPECT_EQ(passphrase_.Now(), (Typed{2, false}));
  tasks_.FastForwardBy(base::Seconds(1));
  EXPECT_EQ(passphrase_.Now(), Typed());
  EXPECT_EQ(heard_.changes.back(), Typed());

  Type('c');
  Enter();
  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"c"}));
  tasks_.FastForwardBy(base::Minutes(1));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, true}));
}

// The page hears how many characters are typed, and the compositor what they
// are once Enter offers them.
TEST_F(DeskPassphraseTest, ThePageHearsOnlyTheLength) {
  EXPECT_TRUE(Type('h', DomCode::US_H));
  EXPECT_TRUE(Type(' ', DomCode::SPACE));
  EXPECT_TRUE(Type(u'é', DomCode::US_E));
  EXPECT_TRUE(Enter());

  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"h é"}));
  EXPECT_EQ(
      heard_.changes,
      (std::vector<Typed>{{1, false}, {2, false}, {3, false}, {3, true}}));
}

// A modifier says which characters are capitals and symbols, whatever the
// layout makes of it.
TEST_F(DeskPassphraseTest, ThePageNeverHearsAModifier) {
  for (const DomCode code :
       {DomCode::SHIFT_LEFT, DomCode::ALT_RIGHT, DomCode::CONTROL_LEFT,
        DomCode::META_LEFT, DomCode::CAPS_LOCK, DomCode::NUM_LOCK}) {
    EXPECT_TRUE(Tap(code, DomKey::SHIFT));
    EXPECT_TRUE(Tap(code, DomKey::ARROW_LEFT));
    EXPECT_TRUE(Tap(code, DomKey::FromCharacter('x')));
  }

  EXPECT_TRUE(heard_.changes.empty());
}

// The shell can choose the layout. One that makes a letter an arrow, an editing
// key or nothing at all still hands the page neither the key nor a sign of
// which it was.
TEST_F(DeskPassphraseTest, NoLayoutHandsThePageAWritingKey) {
  size_t length = 0;
  for (const DomKey key :
       {DomKey::ARROW_LEFT, DomKey::UNIDENTIFIED, DomKey::BACKSPACE,
        DomKey::ESCAPE, DomKey::ENTER, DomKey::SHIFT,
        DomKey::DeadKeyFromCombiningCharacter(0x301)}) {
    EXPECT_TRUE(Tap(DomCode::US_A, key));
    EXPECT_EQ(passphrase_.Now(), (Typed{++length, false}));
  }
  EXPECT_TRUE(heard_.offered.empty());
  EXPECT_TRUE(Tap(DomCode::US_A, DomKey::ARROW_LEFT, ui::EF_COMMAND_DOWN));
  EXPECT_TRUE(Tap(DomCode::US_A, DomKey::ARROW_LEFT, ui::EF_CONTROL_DOWN));
  EXPECT_EQ(passphrase_.Now(), (Typed{length + 2, false}));
}

// A dead key and the letter after it type one character.
TEST_F(DeskPassphraseTest, ADeadKeyCombines) {
  EXPECT_TRUE(
      Tap(DomCode::QUOTE, DomKey::DeadKeyFromCombiningCharacter(0x301)));
  EXPECT_TRUE(Type('e', DomCode::US_E));
  EXPECT_TRUE(Enter());

  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"é"}));
  EXPECT_EQ(heard_.changes,
            (std::vector<Typed>{{1, false}, {2, false}, {2, true}}));
}

// A compose key on a modifier combines too, and the page is not told of it.
TEST_F(DeskPassphraseTest, AComposeKeyOnAModifierCombines) {
  Type('a');
  EXPECT_TRUE(Tap(DomCode::ALT_RIGHT, DomKey::COMPOSE));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
  Type('\'', DomCode::QUOTE);
  Type('e', DomCode::US_E);
  EXPECT_EQ(passphrase_.Now(), (Typed{3, false}));

  // Both keys and the compose key ahead of them.
  Tap(DomCode::BACKSPACE, DomKey::BACKSPACE);
  Tap(DomCode::BACKSPACE, DomKey::BACKSPACE);
  Type('b');
  Enter();
  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"ab"}));
}

// Backspace takes back a dead key before anything typed ahead of it.
TEST_F(DeskPassphraseTest, BackspaceTakesBackADeadKey) {
  Type('a');
  Tap(DomCode::QUOTE, DomKey::DeadKeyFromCombiningCharacter(0x301));
  EXPECT_EQ(passphrase_.Now(), (Typed{2, false}));
  EXPECT_TRUE(Tap(DomCode::BACKSPACE, DomKey::BACKSPACE));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));

  Type('e');
  Enter();
  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"ae"}));
}

TEST_F(DeskPassphraseTest, BackspaceErasesOneAndTheRestAreForgottenTogether) {
  Type(u'é');
  Type('b');
  EXPECT_TRUE(Tap(DomCode::BACKSPACE, DomKey::BACKSPACE));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));

  EXPECT_TRUE(Tap(DomCode::ESCAPE, DomKey::ESCAPE));
  EXPECT_EQ(passphrase_.Now(), Typed());

  Type('c');
  EXPECT_TRUE(Press(DomCode::CONTROL_LEFT, DomKey::CONTROL));
  EXPECT_TRUE(
      Tap(DomCode::US_F, DomKey::FromCharacter('u'), ui::EF_CONTROL_DOWN));
  EXPECT_EQ(passphrase_.Now(), Typed());

  Type('d');
  EXPECT_TRUE(Tap(DomCode::BACKSPACE, DomKey::BACKSPACE, ui::EF_CONTROL_DOWN));
  EXPECT_EQ(passphrase_.Now(), Typed());
  EXPECT_TRUE(heard_.offered.empty());
}

// Keys that type nothing drive the panels on a lock screen.
TEST_F(DeskPassphraseTest, KeysThatTypeNothingAreThePages) {
  EXPECT_FALSE(Tap(DomCode::ARROW_LEFT, DomKey::ARROW_LEFT));
  EXPECT_FALSE(Tap(DomCode::TAB, DomKey::TAB));
  EXPECT_FALSE(Tap(DomCode::DEL, DomKey::DEL));
  EXPECT_FALSE(Tap(DomCode::F5, DomKey::F5));
  EXPECT_FALSE(Tap(DomCode::VOLUME_UP, DomKey::AUDIO_VOLUME_UP));
  EXPECT_FALSE(Tap(DomCode::BRIGHTNESS_UP, DomKey::BRIGHTNESS_UP));

  // Unless the layout has one type.
  EXPECT_TRUE(Tap(DomCode::INSERT, DomKey::FromCharacter('i')));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
}

// A shortcut types nothing, and no page hears it.
TEST_F(DeskPassphraseTest, AShortcutTypesNothing) {
  const DomKey l = DomKey::FromCharacter('l');
  EXPECT_TRUE(Press(DomCode::META_LEFT, DomKey::META));
  EXPECT_TRUE(Tap(DomCode::US_L, l, ui::EF_COMMAND_DOWN));
  EXPECT_TRUE(Release(DomCode::META_LEFT, DomKey::META));
  EXPECT_TRUE(Press(DomCode::CONTROL_LEFT, DomKey::CONTROL));
  EXPECT_TRUE(Tap(DomCode::US_L, l, ui::EF_CONTROL_DOWN));

  EXPECT_TRUE(heard_.changes.empty());
}

// Caps Lock is often another key, and works as one.
TEST_F(DeskPassphraseTest, CapsLockCanBeAnEditingKey) {
  Type('a');
  Type('b');
  EXPECT_TRUE(Tap(DomCode::CAPS_LOCK, DomKey::BACKSPACE));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
  EXPECT_TRUE(Tap(DomCode::CAPS_LOCK, DomKey::ESCAPE));
  EXPECT_EQ(passphrase_.Now(), Typed());

  // It may be pressed for a capital, so the page never has it.
  EXPECT_TRUE(Tap(DomCode::CAPS_LOCK, DomKey::ESCAPE));
}

// With nothing typed, Enter presses the page's button and Escape closes its
// panel.
TEST_F(DeskPassphraseTest, EnterAndEscapeAreThePagesWithNothingTyped) {
  EXPECT_FALSE(Enter());
  EXPECT_FALSE(Tap(DomCode::ESCAPE, DomKey::ESCAPE));
  EXPECT_TRUE(heard_.offered.empty());
}

// The shell's Unlock button offers what is typed, or nothing at all for an
// account with no password.
TEST_F(DeskPassphraseTest, ThePageCanOfferWhatIsTyped) {
  Type('a');
  passphrase_.Offer();
  SetLocked(true);
  passphrase_.Offer();

  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"a", ""}));
}

TEST_F(DeskPassphraseTest, AnOpenDeskIsOfferedNothing) {
  SetLocked(false);
  passphrase_.Offer();
  passphrase_.PageOffered();

  EXPECT_TRUE(heard_.offered.empty());
  EXPECT_EQ(passphrase_.Now(), Typed());
}

// Keys typed during a check go nowhere, and only its answer ends it.
TEST_F(DeskPassphraseTest, ACheckTakesKeysAndDropsThem) {
  Type('a');
  Enter();
  EXPECT_TRUE(Type('b'));
  EXPECT_TRUE(Enter());
  passphrase_.Offer();
  EXPECT_EQ(passphrase_.Now(), (Typed{1, true}));
  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"a"}));

  SetLocked(true);
  EXPECT_EQ(passphrase_.Now(), Typed());
}

// Each page's channel hears that the desk is locked, and hears it again when
// another connects.
TEST_F(DeskPassphraseTest, HearingAgainThatItIsLockedKeepsWhatIsTyped) {
  Type('a');
  SetLocked(true);

  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
}

TEST_F(DeskPassphraseTest, OpeningForgetsWhatIsTyped) {
  Type('a');
  SetLocked(false);
  SetLocked(true);

  EXPECT_EQ(passphrase_.Now(), Typed());
}

// A passphrase from the page's own on-screen keyboard is checked like a typed
// one, and replaces it.
TEST_F(DeskPassphraseTest, APagesOwnPassphraseReplacesWhatIsTyped) {
  Type('a');
  passphrase_.PageOffered();
  EXPECT_EQ(passphrase_.Now(), (Typed{0, true}));

  SetLocked(true);
  EXPECT_FALSE(Enter());
  EXPECT_TRUE(heard_.offered.empty());
}

// A release goes where its press went: the Enter that opened the desk lands in
// no window, and a key held as the desk locked is let go of.
TEST_F(DeskPassphraseTest, AReleaseFollowsItsPress) {
  Type('a');
  Press(DomCode::ENTER, DomKey::ENTER);
  SetLocked(false);
  EXPECT_TRUE(Press(DomCode::ENTER, DomKey::ENTER, ui::EF_IS_REPEAT));
  EXPECT_TRUE(Release(DomCode::ENTER, DomKey::ENTER));

  EXPECT_FALSE(Press(DomCode::SHIFT_LEFT, DomKey::SHIFT));
  SetLocked(true);
  EXPECT_FALSE(Release(DomCode::SHIFT_LEFT, DomKey::SHIFT));
}

// A key held as the desk locked repeats into it, and was not meant for it.
TEST_F(DeskPassphraseTest, AKeyHeldSinceBeforeTheLockTypesNothing) {
  const DomKey l = DomKey::FromCharacter('l');
  EXPECT_TRUE(Press(DomCode::US_L, l, ui::EF_IS_REPEAT));
  EXPECT_EQ(passphrase_.Now(), Typed());

  EXPECT_TRUE(Press(DomCode::US_L, l));
  EXPECT_TRUE(Press(DomCode::US_L, l, ui::EF_IS_REPEAT));
  EXPECT_EQ(passphrase_.Now(), (Typed{2, false}));
}

// Ctrl+Alt+Delete locks for real, whatever a page draws, and no page or window
// hears it.
TEST_F(DeskPassphraseTest, CtrlAltDeleteLocksAndReachesNoPage) {
  SetLocked(false);
  const int chord = ui::EF_CONTROL_DOWN | ui::EF_ALT_DOWN;
  EXPECT_FALSE(Press(DomCode::CONTROL_LEFT, DomKey::CONTROL));
  EXPECT_FALSE(Press(DomCode::ALT_LEFT, DomKey::ALT));
  EXPECT_TRUE(Press(DomCode::DEL, DomKey::DEL, chord));
  EXPECT_TRUE(Press(DomCode::DEL, DomKey::DEL, chord | ui::EF_IS_REPEAT));
  EXPECT_TRUE(Release(DomCode::DEL, DomKey::DEL, chord));
  EXPECT_EQ(heard_.asks.size(), 1u);

  // At a locked desk it starts the passphrase over.
  SetLocked(true);
  Answer(true);
  Release(DomCode::ALT_LEFT, DomKey::ALT);
  Release(DomCode::CONTROL_LEFT, DomKey::CONTROL);
  Type('a');
  EXPECT_TRUE(CtrlAltDelete());
  EXPECT_EQ(passphrase_.Now(), Typed());
}

// No layout loses it: only the keys pressed count.
TEST_F(DeskPassphraseTest, CtrlAltDeleteIsReadByTheKeysPlaces) {
  EXPECT_TRUE(CtrlAltDelete(ui::EF_NONE));
  EXPECT_TRUE(CtrlAltDelete(ui::EF_SHIFT_DOWN | ui::EF_COMMAND_DOWN));
  EXPECT_EQ(heard_.asks.size(), 2u);

  Press(DomCode::CONTROL_RIGHT, DomKey::UNIDENTIFIED);
  Press(DomCode::ALT_RIGHT, DomKey::ALT_GRAPH);
  EXPECT_TRUE(Tap(DomCode::NUMPAD_DECIMAL, DomKey::FromCharacter('.')));
  EXPECT_EQ(heard_.asks.size(), 3u);
  Release(DomCode::ALT_RIGHT, DomKey::ALT_GRAPH);

  // Flags alone are only the layout's word.
  EXPECT_FALSE(
      Tap(DomCode::DEL, DomKey::DEL, ui::EF_CONTROL_DOWN | ui::EF_ALT_DOWN));
  EXPECT_EQ(heard_.asks.size(), 3u);
}

// The keys typed before the compositor has locked are for the lock too.
TEST_F(DeskPassphraseTest, KeysAreTakenFromCtrlAltDeleteOn) {
  SetLocked(false);
  EXPECT_FALSE(passphrase_.Taking());
  CtrlAltDelete();
  EXPECT_TRUE(passphrase_.Taking());
  EXPECT_TRUE(Type('a'));
  // Said before the compositor heard the ask.
  SetLocked(false);
  EXPECT_TRUE(Type('b'));
  SetLocked(true);
  Answer(true);

  EXPECT_TRUE(Type('c'));
  Enter();
  EXPECT_EQ(heard_.offered, (std::vector<std::string>{"abc"}));
}

// Enter pressed that early is not refused by the desk locking.
TEST_F(DeskPassphraseTest, ACheckOutlivesTheDeskLocking) {
  SetLocked(false);
  CtrlAltDelete();
  Type('a');
  Enter();
  SetLocked(true);
  Answer(true);
  EXPECT_EQ(passphrase_.Now(), (Typed{1, true}));

  SetLocked(true);
  EXPECT_EQ(passphrase_.Now(), Typed());
}

// A check whose answer was lost would keep every key. Ctrl+Alt+Delete ends it,
// and the old answer, if it comes, erases nothing typed since.
TEST_F(DeskPassphraseTest, CtrlAltDeleteEndsACheck) {
  Type('a');
  Enter();
  CtrlAltDelete();
  Answer(true);
  EXPECT_EQ(passphrase_.Now(), Typed());

  Type('b');
  SetLocked(true);
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
}

// The compositor answers no passphrase offered to an open desk, so a page that
// offers one before the desk has locked starts no check.
TEST_F(DeskPassphraseTest, APageOffersNothingBeforeTheDeskLocks) {
  SetLocked(false);
  CtrlAltDelete();
  Type('a');
  passphrase_.PageOffered();
  passphrase_.Offer();
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));
  EXPECT_TRUE(heard_.offered.empty());
}

// A desk nothing could unlock does not lock, and gets its keys back.
TEST_F(DeskPassphraseTest, ADeskThatCannotLockGetsItsKeysBack) {
  SetLocked(false);
  CtrlAltDelete();
  Type('a');
  // The answer to an ask from before.
  passphrase_.Answered(channel_, heard_.asks.back() - 1, false);
  EXPECT_TRUE(Type('b'));

  Answer(false);
  EXPECT_FALSE(Type('c'));
  EXPECT_EQ(passphrase_.Now(), Typed());
}

// A page that goes away takes its ask with it. The next one asks again, and so
// does one whose compositor was replaced.
TEST_F(DeskPassphraseTest, AnUnansweredAskIsAskedAgain) {
  SetLocked(false);
  CtrlAltDelete();
  passphrase_.RemoveChannel(channel_);
  EXPECT_TRUE(Type('a'));

  Heard next;
  const DeskPassphrase::ChannelId id = passphrase_.AddChannel(Into(&next));
  EXPECT_EQ(next.asks, heard_.asks);
  passphrase_.AskAgain(id);
  EXPECT_EQ(next.asks.size(), 2u);
  passphrase_.Answered(id, next.asks.back(), true);
  passphrase_.AskAgain(id);
  EXPECT_EQ(next.asks.size(), 2u);
}

// A browser with no desk has nothing to answer.
TEST_F(DeskPassphraseTest, WithoutADeskCtrlAltDeleteTakesNoOtherKey) {
  DeskPassphrase none;
  for (const DomCode code :
       {DomCode::CONTROL_LEFT, DomCode::ALT_LEFT, DomCode::DEL}) {
    EXPECT_EQ(none.Take(Key(ui::EventType::kKeyPressed, code, DomKey::NONE,
                            ui::EF_NONE)),
              code == DomCode::DEL);
  }
  EXPECT_FALSE(none.Taking());
}

// Channels hear the compositor at their own pace. The desk is locked while any
// of them says so, and a page that goes away does not open it.
TEST_F(DeskPassphraseTest, TheDeskIsLockedWhileAnyChannelSaysSo) {
  Heard second;
  const DeskPassphrase::ChannelId other = passphrase_.AddChannel(Into(&second));
  passphrase_.SetLocked(other, false);
  EXPECT_TRUE(Type('a'));
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));

  passphrase_.RemoveChannel(channel_);
  EXPECT_FALSE(passphrase_.Taking());
  passphrase_.SetLocked(other, true);
  passphrase_.RemoveChannel(other);
  EXPECT_TRUE(passphrase_.Taking());
}

// Every channel is asked to lock, so one page cannot keep the desk open. The
// first still open is offered the passphrase, once.
TEST_F(DeskPassphraseTest, EveryChannelLocksAndOneOffers) {
  Heard second;
  passphrase_.AddChannel(Into(&second));
  CtrlAltDelete();
  EXPECT_EQ(heard_.asks.size(), 1u);
  EXPECT_EQ(second.asks, heard_.asks);
  Answer(true);

  passphrase_.RemoveChannel(channel_);
  Type('a');
  Enter();
  EXPECT_TRUE(heard_.offered.empty());
  EXPECT_EQ(second.offered, (std::vector<std::string>{"a"}));
}

// With the shell reloading there is no way to the compositor. What is typed
// waits for the new page.
TEST_F(DeskPassphraseTest, WhatIsTypedOutlivesAPage) {
  Type('a');
  passphrase_.RemoveChannel(channel_);
  EXPECT_TRUE(Enter());
  EXPECT_EQ(passphrase_.Now(), (Typed{1, false}));

  Heard next;
  passphrase_.AddChannel(Into(&next));
  Enter();
  EXPECT_EQ(next.offered, (std::vector<std::string>{"a"}));
}

}  // namespace
}  // namespace domicile
