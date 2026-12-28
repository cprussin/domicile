// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_TRIAL_CARD_H_
#define COMPONENTS_DOMICILE_BROWSER_TRIAL_CARD_H_

#include <optional>
#include <string_view>

#include "base/values.h"
#include "components/domicile/common/command_lines.h"
#include "components/domicile/common/command_replies.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {

// The function the card's page defines to be shown a trial.
inline constexpr std::string_view kAskAboutTrial = "askAboutTrial";

// The most room the card's page has to draw in, on a display of size `desk`.
gfx::Size TrialCardRoom(const gfx::Size& desk);

// Where the card is on a display of size `desk`: at the bottom, in the middle.
// Its page asked for the size `[width, height]` when it drew, and gets no more
// than `TrialCardRoom`. Empty for anything that is no size.
std::optional<gfx::Rect> TrialCardBounds(const base::ListValue& drew,
                                         const gfx::Size& desk);

// What the card's page shows, as `askAboutTrial` takes it.
base::DictValue TrialCardForPage(
    const command_wire::CommandShowTrialCard& card);

// What the user picked, from what the card's page sent: `["keep"]`, `["back"]`,
// `["undo"]`, `["stop"]`, or `["change", text]`. Empty for anything else.
std::optional<command_wire::ReplyTrialCard> TrialCardAnswer(
    const base::ListValue& args);

// Whether the card stays up after `picked`, for the next `show_trial_card`.
bool TrialCardStays(command_wire::TrialCardPick picked);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_TRIAL_CARD_H_
