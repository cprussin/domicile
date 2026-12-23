// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_
#define COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_

#include <optional>

#include "base/values.h"
#include "components/domicile/common/host_lines.h"
#include "components/domicile/common/written_lines.h"

namespace domicile {

// `question`, as Domicile's own page reads it.
base::DictValue QuestionForPage(const wire::ShellQuestion& question);

// What the user answered `question`, from what Domicile's own page sent:
// `[id, "agreed", [permission, …]]` or `[id, "declined"]`. Empty for anything
// else, such as a permission nobody asked for, which allows nothing.
std::optional<wire::ShellAnswer> AnswerFromPage(
    const base::ListValue& args,
    const wire::ShellQuestion& question);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_
