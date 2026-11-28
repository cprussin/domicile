// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/input_method_lines.h"

#include <string>
#include <utility>

namespace domicile {

base::DictValue TextInputMessage(const ui::DeskTextField& field) {
  base::DictValue described;
  described.Set("enabled", field.enabled);
  if (field.surrounding) {
    described.Set("surrounding",
                  base::DictValue()
                      .Set("text", *field.surrounding)
                      .Set("cursor", static_cast<int>(field.cursor))
                      .Set("anchor", static_cast<int>(field.anchor)));
  }
  described.Set("hint", static_cast<int>(field.hint));
  described.Set("purpose", static_cast<int>(field.purpose));
  if (field.caret) {
    base::ListValue caret;
    caret.Append(field.caret->x());
    caret.Append(field.caret->y());
    caret.Append(field.caret->width());
    caret.Append(field.caret->height());
    described.Set("cursor", std::move(caret));
  }
  base::DictValue message;
  message.Set("type", "text_input");
  message.Set("field", std::move(described));
  return message;
}

base::DictValue KeyForInputMethodMessage(uint32_t evdev_code, bool pressed) {
  base::DictValue message;
  message.Set("type", "key_for_input_method");
  message.Set("keycode", static_cast<int>(evdev_code));
  message.Set("pressed", pressed);
  return message;
}

HeardComposition CompositionOf(const wire::HostLineComposition& line) {
  HeardComposition heard;
  heard.serial = line.serial;
  if (line.preedit) {
    heard.composition.preedit =
        ui::DeskPreedit{.text = line.preedit->text,
                        .cursor_begin = line.preedit->cursor_begin,
                        .cursor_end = line.preedit->cursor_end};
  }
  heard.composition.commit = line.commit;
  if (line.delete_) {
    heard.composition.deleted =
        std::make_pair((*line.delete_)[0], (*line.delete_)[1]);
  }
  return heard;
}

PassedKey PassedKeyOf(const wire::HostLineKeyPassed& line) {
  return PassedKey{
      .serial = line.serial, .evdev_code = line.keycode, .pressed = line.pressed};
}

}  // namespace domicile
