// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/trial_card.h"

#include <algorithm>
#include <optional>

#include "base/values.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {
namespace {

// Between the card and the display's edges, in DIPs.
constexpr int kMargin = 20;

// Wide enough for two long shell names beside the buttons, and never most of
// the desk, which the user is there to see.
constexpr int kWidest = 640;
constexpr int kTallest = 320;

}  // namespace

gfx::Size TrialCardRoom(const gfx::Size& desk) {
  // gfx::Size holds nothing below zero.
  return gfx::Size(std::min(kWidest, desk.width() - 2 * kMargin),
                   std::min(kTallest, desk.height() - 2 * kMargin));
}

std::optional<gfx::Rect> TrialCardBounds(const base::ListValue& drew,
                                         const gfx::Size& desk) {
  if (drew.size() != 2 || !drew[0].is_int() || !drew[1].is_int() ||
      drew[0].GetInt() <= 0 || drew[1].GetInt() <= 0) {
    return std::nullopt;
  }
  gfx::Size size(drew[0].GetInt(), drew[1].GetInt());
  size.SetToMin(TrialCardRoom(desk));
  return gfx::Rect((desk.width() - size.width()) / 2,
                   desk.height() - kMargin - size.height(), size.width(),
                   size.height());
}

std::optional<command_wire::TrialCardClosed> TrialCardPick(
    const base::ListValue& args) {
  if (args.size() != 1 || !args[0].is_string()) {
    return std::nullopt;
  }
  if (args[0].GetString() == "keep") {
    return command_wire::TrialCardClosed::kKeep;
  }
  if (args[0].GetString() == "back") {
    return command_wire::TrialCardClosed::kBack;
  }
  return std::nullopt;
}

}  // namespace domicile
