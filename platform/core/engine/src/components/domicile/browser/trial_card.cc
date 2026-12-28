// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/trial_card.h"

#include <algorithm>
#include <optional>
#include <string>
#include <utility>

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

base::DictValue TrialCardForPage(
    const command_wire::CommandShowTrialCard& card) {
  base::Value changes;
  if (card.changes) {
    changes = base::Value(
        base::DictValue()
            .Set("made", static_cast<int>(card.changes->made))
            .Set("changing", card.changes->changing)
            .Set("note", card.changes->note ? base::Value(*card.changes->note)
                                            : base::Value()));
  }
  return base::DictValue()
      .Set("trying", card.trying)
      .Set("backTo", card.back_to)
      .Set("changes", std::move(changes));
}

std::optional<command_wire::ReplyTrialCard> TrialCardAnswer(
    const base::ListValue& args) {
  using command_wire::TrialCardPick;
  if (args.empty() || !args[0].is_string()) {
    return std::nullopt;
  }
  const std::string& picked = args[0].GetString();
  if (picked == "change") {
    if (args.size() != 2 || !args[1].is_string() ||
        args[1].GetString().empty()) {
      return std::nullopt;
    }
    return command_wire::ReplyTrialCard{.change = args[1].GetString(),
                                        .picked = TrialCardPick::kChange};
  }
  if (args.size() != 1) {
    return std::nullopt;
  }
  for (const auto& [name, pick] : {std::pair("keep", TrialCardPick::kKeep),
                                   std::pair("back", TrialCardPick::kBack),
                                   std::pair("undo", TrialCardPick::kUndo),
                                   std::pair("stop", TrialCardPick::kStop)}) {
    if (picked == name) {
      return command_wire::ReplyTrialCard{.picked = pick};
    }
  }
  return std::nullopt;
}

bool TrialCardStays(command_wire::TrialCardPick picked) {
  switch (picked) {
    case command_wire::TrialCardPick::kChange:
    case command_wire::TrialCardPick::kUndo:
    case command_wire::TrialCardPick::kStop:
      return true;
    case command_wire::TrialCardPick::kKeep:
    case command_wire::TrialCardPick::kBack:
    case command_wire::TrialCardPick::kHidden:
      return false;
  }
}

}  // namespace domicile
