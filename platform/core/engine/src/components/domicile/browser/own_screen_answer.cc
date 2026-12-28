// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_answer.h"

#include <stddef.h>
#include <stdint.h>

#include <algorithm>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/functional/bind.h"

namespace domicile {
namespace {

constexpr size_t kId = 0;
constexpr size_t kKind = 1;
constexpr size_t kAllowed = 2;
constexpr size_t kAnswer = 1;
constexpr size_t kChoice = 2;
constexpr size_t kText = 3;
constexpr size_t kUsername = 2;
constexpr size_t kPassword = 3;
constexpr size_t kAction = 1;
constexpr size_t kIndex = 2;

constexpr char kAgreed[] = "agreed";
constexpr char kDeclined[] = "declined";

// The `PortalKind` that asks for files.
constexpr char kFileChooser[] = "file_chooser";

constexpr char kAllow[] = "allow";
constexpr char kDeny[] = "deny";
constexpr char kSiteAllowed[] = "allowed";

constexpr char kCancel[] = "cancel";
constexpr char kSitePaths[] = "paths";

constexpr char kSiteChoice[] = "choice";
constexpr char kSiteText[] = "text";

constexpr char kSiteUsername[] = "username";
constexpr char kSitePassword[] = "password";

constexpr char kSiteAction[] = "action";
constexpr char kSiteIndex[] = "index";

constexpr std::pair<std::string_view, mojom::WebViewIdentityAction>
    kIdentityActions[] = {
        {"choose", mojom::WebViewIdentityAction::kChoose},
        {"dismiss", mojom::WebViewIdentityAction::kDismiss},
        {"more-details", mojom::WebViewIdentityAction::kMoreDetails},
        {"sign-in-to-provider",
         mojom::WebViewIdentityAction::kSignInToProvider},
};

// The action `name` names, or `kNone`.
mojom::WebViewIdentityAction IdentityActionNamed(const std::string& name) {
  const auto* named = std::ranges::find(
      kIdentityActions, name,
      &std::pair<std::string_view, mojom::WebViewIdentityAction>::first);
  return named == std::ranges::end(kIdentityActions)
             ? mojom::WebViewIdentityAction::kNone
             : named->second;
}

bool AsksFor(const wire::ShellQuestion& question,
             const std::string& permission) {
  return std::ranges::find(question.permissions, permission,
                           &wire::AskedPermission::permission) !=
         question.permissions.end();
}

base::DictValue ShellLine(uint32_t id, wire::ShellAnswer answer) {
  return wire::WriteLine(
      wire::ChromeLineAnswerAboutShell{.answer = std::move(answer), .id = id});
}

base::DictValue AppLine(int id, base::DictValue answer) {
  return base::DictValue()
      .Set("type", "answer_for_app")
      .Set("id", id)
      .Set("answer", std::move(answer));
}

std::optional<base::DictValue> ReadShellAnswer(
    const wire::ShellQuestion& question,
    const base::ListValue& args) {
  std::optional<wire::ShellAnswer> answer = AnswerFromPage(args, question);
  if (!answer) {
    return std::nullopt;
  }
  return ShellLine(question.id, *std::move(answer));
}

std::optional<base::DictValue> ReadAppAnswer(int id,
                                             const base::ListValue& args) {
  if (args.size() <= kAnswer || args[kId] != id || !args[kAnswer].is_dict() ||
      args[kAnswer].GetDict().FindString("kind") == nullptr) {
    return std::nullopt;
  }
  return AppLine(id, args[kAnswer].GetDict().Clone());
}

// Whether `args` allows the question `id`, or `std::nullopt` when it answers
// no such question.
std::optional<bool> Allowed(int id, const base::ListValue& args) {
  if (args.size() <= kAnswer || args[kId] != id ||
      (args[kAnswer] != kAllow && args[kAnswer] != kDeny)) {
    return std::nullopt;
  }
  return args[kAnswer] == kAllow;
}

std::optional<base::DictValue> ReadSiteAnswer(int id,
                                              const base::ListValue& args) {
  const std::optional<bool> allowed = Allowed(id, args);
  if (!allowed) {
    return std::nullopt;
  }
  return base::DictValue().Set(kSiteAllowed, *allowed);
}

std::optional<base::DictValue> ReadSiteFiles(int id,
                                             const base::ListValue& args) {
  if (args.size() <= kAnswer || args[kId] != id) {
    return std::nullopt;
  }
  if (args[kAnswer] == kCancel) {
    return base::DictValue();
  }
  if (!args[kAnswer].is_list() || args[kAnswer].GetList().empty() ||
      !std::ranges::all_of(args[kAnswer].GetList(), &base::Value::is_string)) {
    return std::nullopt;
  }
  return base::DictValue().Set(kSitePaths, args[kAnswer].GetList().Clone());
}

std::optional<base::DictValue> ReadSitePrompt(int id,
                                              const base::ListValue& args) {
  const std::optional<bool> allowed = Allowed(id, args);
  if (allowed == false) {
    return base::DictValue();
  }
  if (!allowed || args.size() <= kText || !args[kChoice].is_int() ||
      !args[kText].is_string()) {
    return std::nullopt;
  }
  return base::DictValue()
      .Set(kSiteChoice, args[kChoice].GetInt())
      .Set(kSiteText, args[kText].GetString());
}

std::optional<base::DictValue> ReadSiteSignIn(int id,
                                              const base::ListValue& args) {
  const std::optional<bool> allowed = Allowed(id, args);
  if (allowed == false) {
    return base::DictValue();
  }
  if (!allowed || args.size() <= kPassword || !args[kUsername].is_string() ||
      !args[kPassword].is_string()) {
    return std::nullopt;
  }
  return base::DictValue()
      .Set(kSiteUsername, args[kUsername].GetString())
      .Set(kSitePassword, args[kPassword].GetString());
}

std::optional<base::DictValue> ReadSiteIdentity(int id,
                                                const base::ListValue& args) {
  if (args.size() <= kIndex || args[kId] != id || !args[kAction].is_string() ||
      !args[kIndex].is_int() ||
      IdentityActionNamed(args[kAction].GetString()) ==
          mojom::WebViewIdentityAction::kNone) {
    return std::nullopt;
  }
  return base::DictValue()
      .Set(kSiteAction, args[kAction].GetString())
      .Set(kSiteIndex, args[kIndex].GetInt());
}

}  // namespace

OwnScreenQuestion OwnScreenQuestion::Clone() const {
  return {.ask = ask,
          .id = id,
          .about = about,
          .page = page.Clone(),
          .read = read,
          .picks_files = picks_files,
          .unanswered = unanswered.Clone()};
}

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
  base::ListValue everyday;
  if (question.everyday) {
    for (const std::string& permission : *question.everyday) {
      everyday.Append(permission);
    }
  }
  base::DictValue page;
  // The compositor's ids never come near two billion.
  page.Set("id", static_cast<int>(question.id));
  page.Set("name", question.name);
  page.Set("shell", question.shell);
  if (question.publisher) {
    base::DictValue publisher;
    if (question.publisher->repository) {
      publisher.Set("repository", *question.publisher->repository);
    }
    page.Set("publisher", std::move(publisher));
  }
  page.Set("firstUse", question.first_use);
  page.Set("starting", question.starting.value_or(false));
  page.Set("permissions", std::move(permissions));
  page.Set("everyday", std::move(everyday));
  if (question.taken_down) {
    page.Set("takenDown", *question.taken_down);
  }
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
  if (kind != kAgreed || args.size() <= kAllowed || !args[kAllowed].is_list()) {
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

OwnScreenQuestion AboutShell(wire::ShellQuestion question) {
  return {.ask = kAskAboutShell,
          .id = question.id,
          .about = question.shell,
          .page = QuestionForPage(question),
          .read = base::BindRepeating(&ReadShellAnswer, question),
          .unanswered = ShellLine(question.id, wire::ShellAnswerUnanswered())};
}

std::optional<OwnScreenQuestion> ForApp(base::DictValue line) {
  const std::optional<int> id = line.FindIntByDottedPath("request.id");
  if (!id) {
    return std::nullopt;
  }
  const std::string* app = line.FindStringByDottedPath("request.app_id");
  const std::string* kind = line.FindStringByDottedPath("request.kind");
  const bool picks_files = kind != nullptr && *kind == kFileChooser;
  return OwnScreenQuestion{
      .ask = kAskForApp,
      .id = static_cast<uint32_t>(*id),
      .about = app == nullptr ? std::string() : *app,
      .page = std::move(line),
      .read = base::BindRepeating(&ReadAppAnswer, *id),
      .picks_files = picks_files,
      .unanswered = AppLine(*id, base::DictValue().Set("kind", "refused"))};
}

OwnScreenQuestion ForSite(uint32_t id,
                          const std::string& origin,
                          base::ListValue permissions) {
  const int page_id = static_cast<int>(id);
  return {.ask = kAskForSite,
          .id = id,
          .about = origin,
          .page = base::DictValue()
                      .Set("id", page_id)
                      .Set("origin", origin)
                      .Set("permissions", std::move(permissions)),
          .read = base::BindRepeating(&ReadSiteAnswer, page_id),
          .unanswered = base::DictValue()};
}

OwnScreenQuestion ForSiteFiles(uint32_t id,
                               const std::string& origin,
                               base::DictValue files) {
  const int page_id = static_cast<int>(id);
  return {.ask = kAskForSite,
          .id = id,
          .about = origin,
          .page = base::DictValue()
                      .Set("id", page_id)
                      .Set("origin", origin)
                      .Set("files", std::move(files)),
          .read = base::BindRepeating(&ReadSiteFiles, page_id),
          .picks_files = true,
          .unanswered = base::DictValue()};
}

OwnScreenQuestion ForSitePrompt(uint32_t id,
                                const std::string& origin,
                                std::string_view what,
                                base::DictValue asked) {
  const int page_id = static_cast<int>(id);
  return {.ask = kAskForSite,
          .id = id,
          .about = origin,
          .page = base::DictValue()
                      .Set("id", page_id)
                      .Set("origin", origin)
                      .Set(what, std::move(asked)),
          .read = base::BindRepeating(&ReadSitePrompt, page_id),
          .unanswered = base::DictValue()};
}

OwnScreenQuestion ForSiteSignIn(uint32_t id,
                                const std::string& origin,
                                bool proxy,
                                bool secure) {
  const int page_id = static_cast<int>(id);
  return {
      .ask = kAskForSite,
      .id = id,
      .about = origin,
      .page =
          base::DictValue()
              .Set("id", page_id)
              .Set("origin", origin)
              .Set("signIn",
                   base::DictValue().Set("proxy", proxy).Set("secure", secure)),
      .read = base::BindRepeating(&ReadSiteSignIn, page_id),
      .unanswered = base::DictValue()};
}

OwnScreenQuestion ForSiteIdentity(uint32_t id,
                                  const std::string& origin,
                                  base::DictValue step) {
  const int page_id = static_cast<int>(id);
  return {.ask = kAskForSite,
          .id = id,
          .about = origin,
          .page = base::DictValue()
                      .Set("id", page_id)
                      .Set("origin", origin)
                      .Set("identity", std::move(step)),
          .read = base::BindRepeating(&ReadSiteIdentity, page_id),
          .unanswered = base::DictValue()};
}

std::optional<bool> SiteAllowed(const base::DictValue& line) {
  return line.FindBool(kSiteAllowed);
}

std::optional<std::vector<std::string>> SiteFiles(const base::DictValue& line) {
  const base::ListValue* picked = line.FindList(kSitePaths);
  if (picked == nullptr) {
    return std::nullopt;
  }
  std::vector<std::string> paths;
  for (const base::Value& path : *picked) {
    paths.push_back(path.GetString());
  }
  return paths;
}

std::optional<SitePromptAccepted> SitePromptAnswer(
    const base::DictValue& line) {
  const std::optional<int> choice = line.FindInt(kSiteChoice);
  const std::string* text = line.FindString(kSiteText);
  if (!choice || text == nullptr) {
    return std::nullopt;
  }
  return SitePromptAccepted{.choice = *choice, .text = *text};
}

std::optional<SiteCredentials> SiteSignInAnswer(const base::DictValue& line) {
  const std::string* username = line.FindString(kSiteUsername);
  const std::string* password = line.FindString(kSitePassword);
  if (username == nullptr || password == nullptr) {
    return std::nullopt;
  }
  return SiteCredentials{.username = *username, .password = *password};
}

SiteIdentityAnswered SiteIdentityAnswer(const base::DictValue& line) {
  const std::string* action = line.FindString(kSiteAction);
  const std::optional<int> index = line.FindInt(kSiteIndex);
  if (action == nullptr || !index) {
    return {};
  }
  return {.action = IdentityActionNamed(*action), .index = *index};
}

}  // namespace domicile
