// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/keyboard_layout.h"

#include <memory>

#include "testing/gtest/include/gtest/gtest.h"
#include "ui/events/event_constants.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/keyboard_codes.h"
#include "ui/events/ozone/layout/keyboard_layout_engine_manager.h"
#include "ui/events/ozone/layout/scoped_keyboard_layout_engine.h"
#include "ui/events/ozone/layout/stub/stub_keyboard_layout_engine.h"
#include "ui/events/ozone/layout/xkb/xkb_evdev_codes.h"
#include "ui/events/ozone/layout/xkb/xkb_keyboard_layout_engine.h"

namespace domicile {
namespace {

// A minimal keymap that maps the QWERTY `s` key to `o`, as programmer Dvorak
// does.
//
// `39` is the X keycode for KEY_S: evdev's 31 plus X's offset of 8.
constexpr char kOnWhereQwertyHasS[] = R"(xkb_keymap {
  xkb_keycodes "domicile" {
    minimum = 8;
    maximum = 255;
    <AC02> = 39;
  };
  xkb_types "domicile" {
    virtual_modifiers NumLock;
    type "ONE_LEVEL" {
      modifiers = none;
      level_name[Level1] = "Any";
    };
  };
  xkb_compatibility "domicile" { };
  xkb_symbols "domicile" {
    key <AC02> { type = "ONE_LEVEL", [ o ] };
  };
};
)";

// The Alt and Super keys as most layouts have them: Alt is Meta_L with Shift.
// `<LWIN>` is swapped onto the other Alt's place, as altwin:swap_alt_win does.
constexpr char kAltIsMetaWithShift[] = R"(xkb_keymap {
  xkb_keycodes "domicile" {
    minimum = 8;
    maximum = 255;
    <LFSH> = 50;
    <LALT> = 64;
    <RALT> = 108;
    <LWIN> = 133;
  };
  xkb_types "domicile" {
    virtual_modifiers NumLock;
    type "ONE_LEVEL" {
      modifiers = none;
      level_name[Level1] = "Any";
    };
    type "TWO_LEVEL" {
      modifiers = Shift;
      map[Shift] = Level2;
      level_name[Level1] = "Base";
      level_name[Level2] = "Shift";
    };
  };
  xkb_compatibility "domicile" { };
  xkb_symbols "domicile" {
    key <LFSH> { type = "ONE_LEVEL", [ Shift_L ] };
    key <LALT> { type = "TWO_LEVEL", [ Alt_L, Meta_L ] };
    key <RALT> { type = "ONE_LEVEL", [ Super_L ] };
    key <LWIN> { type = "ONE_LEVEL", [ Meta_L ] };
    modifier_map Shift { <LFSH> };
    modifier_map Mod1 { <LALT> };
    modifier_map Mod4 { <RALT>, <LWIN> };
  };
};
)";

// The layout engine's result for one key press.
struct Decoded {
  bool answered;
  ui::DomKey key;
  ui::KeyboardCode code;
};

Decoded Press(const ui::KeyboardLayoutEngine& engine,
              ui::DomCode code,
              int flags = ui::EF_NONE) {
  Decoded decoded = {false, ui::DomKey::NONE, ui::VKEY_UNKNOWN};
  decoded.answered = engine.Lookup(code, flags, &decoded.key, &decoded.code);
  return decoded;
}

// Without a keymap, Lookup falls back to a table of non-printable keys. It
// still succeeds, but a letter decodes to DomKey::UNIDENTIFIED with the
// US-QWERTY code for its position.
TEST(DomicileKeyboardLayoutTest, WithNoKeymapAPrintableKeyDecodesToNothing) {
  ui::XkbEvdevCodes evdev_codes;
  ui::XkbKeyboardLayoutEngine engine(evdev_codes);

  const Decoded pressed = Press(engine, ui::DomCode::US_S);

  EXPECT_TRUE(pressed.answered) << "it answers, which is why this looked fine";
  EXPECT_EQ(ui::DomKey::UNIDENTIFIED, pressed.key);
  EXPECT_EQ(ui::VKEY_S, pressed.code) << "the position, not the layout";
}

TEST(DomicileKeyboardLayoutTest, TheCompositorsKeymapIsWhatAKeyDecodesAs) {
  ui::XkbEvdevCodes evdev_codes;
  ui::XkbKeyboardLayoutEngine engine(evdev_codes);

  ASSERT_TRUE(ApplyKeymap(&engine, kOnWhereQwertyHasS));

  const Decoded pressed = Press(engine, ui::DomCode::US_S);

  ASSERT_TRUE(pressed.answered);
  EXPECT_EQ(ui::DomKey::FromCharacter('o'), pressed.key)
      << "the character the user's layout puts there";
  EXPECT_EQ(ui::VKEY_O, pressed.code)
      << "and the keycode a shortcut is matched on with it";
}

// A keymap xkb cannot compile is reported as a failure.
TEST(DomicileKeyboardLayoutTest, AKeymapXkbRefusesIsRefusedHere) {
  ui::XkbEvdevCodes evdev_codes;
  ui::XkbKeyboardLayoutEngine engine(evdev_codes);

  EXPECT_FALSE(ApplyKeymap(&engine, "xkb_keymap { this is not one };"));
}

// The shell reads a held Meta as Super and takes the pointer to move windows.
TEST(DomicileKeyboardLayoutTest, AltWithShiftHeldIsNotSuper) {
  ui::XkbEvdevCodes evdev_codes;
  ui::XkbKeyboardLayoutEngine engine(evdev_codes);
  ASSERT_TRUE(ApplyKeymap(&engine, kAltIsMetaWithShift));

  const Decoded pressed =
      Press(engine, ui::DomCode::ALT_LEFT, ui::EF_SHIFT_DOWN);

  ASSERT_TRUE(pressed.answered);
  EXPECT_EQ(ui::DomKey::ALT, pressed.key);
  EXPECT_EQ(ui::VKEY_MENU, pressed.code);
}

// By what the layout makes them, not their place: Super on an Alt key
// (altwin:swap_alt_win) and Meta on the Super key (altwin:meta_win).
TEST(DomicileKeyboardLayoutTest, ARemappedSuperIsSuperWithShiftHeld) {
  ui::XkbEvdevCodes evdev_codes;
  ui::XkbKeyboardLayoutEngine engine(evdev_codes);
  ASSERT_TRUE(ApplyKeymap(&engine, kAltIsMetaWithShift));

  EXPECT_EQ(ui::DomKey::META,
            Press(engine, ui::DomCode::ALT_RIGHT, ui::EF_SHIFT_DOWN).key);
  EXPECT_EQ(ui::DomKey::META,
            Press(engine, ui::DomCode::META_LEFT, ui::EF_SHIFT_DOWN).key);
}

// Nested, the process's engine holds the host seat's keymap, here a stub's
// qwerty. An agent's key, chosen on the desk's keymap, is decoded on that one.
TEST(DomicileKeyboardLayoutTest, TheDesksKeymapIsKeptApartFromTheProcesss) {
  ui::ScopedKeyboardLayoutEngine process(
      std::make_unique<ui::StubKeyboardLayoutEngine>());

  SetProcessKeymap(kOnWhereQwertyHasS);

  const Decoded on_the_desk = Press(DeskKeyboardLayout(), ui::DomCode::US_S);
  ASSERT_TRUE(on_the_desk.answered);
  EXPECT_EQ(ui::DomKey::FromCharacter('o'), on_the_desk.key)
      << "the character the desk's keymap puts there";
  const Decoded in_the_process =
      Press(*ui::KeyboardLayoutEngineManager::GetKeyboardLayoutEngine(),
            ui::DomCode::US_S);
  EXPECT_EQ(ui::DomKey::FromCharacter('s'), in_the_process.key)
      << "the process's own engine keeps its own keymap";
}

}  // namespace
}  // namespace domicile
