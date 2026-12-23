// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_answer.h"

#include <stddef.h>

#include <algorithm>
#include <string>
#include <utility>

namespace domicile {
namespace {

constexpr size_t kId = 0;
constexpr size_t kKind = 1;
constexpr size_t kAllowed = 2;

constexpr char kAgreed[] = "agreed";
constexpr char kDeclined[] = "declined";

bool AsksFor(const wire::ShellQuestion& question,
             const std::string& permission) {
  return std::ranges::find(question.permissions, permission,
                           &wire::AskedPermission::permission) !=
         question.permissions.end();
}

}  // namespace

base::DictValue QuestionForPage(const wire::ShellQuestion& question) {
  base::ListValue permissions;
  for (const wire::AskedPermission& asked : question.permissions) {
    base::DictValue one;
    one.Set("permission", asked.permission);
    if (asked.reason) {
      one.Set("reason", *asked.reason);
    }
    permissions.Append(std::move(one));
  }
  base::DictValue page;
  // The compositor's ids never come near two billion.
  page.Set("id", static_cast<int>(question.id));
  page.Set("name", question.name);
  page.Set("shell", question.shell);
  page.Set("firstUse", question.first_use);
  page.Set("starting", question.starting.value_or(false));
  page.Set("permissions", std::move(permissions));
  return page;
}

std::optional<wire::ShellAnswer> AnswerFromPage(
    const base::ListValue& args,
    const wire::ShellQuestion& question) {
  if (args.size() <= kKind || !args[kKind].is_string() ||
      args[kId] != static_cast<int>(question.id)) {
    return std::nullopt;
  }
  const std::string& kind = args[kKind].GetString();
  if (kind == kDeclined) {
    return wire::ShellAnswerDeclined{};
  }
  if (kind != kAgreed || args.size() <= kAllowed ||
      !args[kAllowed].is_list()) {
    return std::nullopt;
  }
  wire::ShellAnswerAgreed agreed;
  for (const base::Value& permission : args[kAllowed].GetList()) {
    if (!permission.is_string() || !AsksFor(question, permission.GetString())) {
      return std::nullopt;
    }
    agreed.allowed.push_back(permission.GetString());
  }
  return agreed;
}

}  // namespace domicile
