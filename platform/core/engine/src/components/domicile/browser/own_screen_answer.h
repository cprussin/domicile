// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_
#define COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_

#include <stdint.h>

#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/functional/callback.h"
#include "base/values.h"
#include "components/domicile/common/host_lines.h"
#include "components/domicile/common/written_lines.h"
#include "components/domicile/mojom/web_view_guest.mojom-shared.h"

namespace domicile {

// `question`, as Domicile's own page reads it.
base::DictValue QuestionForPage(const wire::ShellQuestion& question);

// What the user answered `question`, from what Domicile's own page sent:
// `[id, "agreed", [permission, …]]` or `[id, "declined"]`. Empty for anything
// else, such as a permission nobody asked for, which allows nothing.
std::optional<wire::ShellAnswer> AnswerFromPage(
    const base::ListValue& args,
    const wire::ShellQuestion& question);

// One thing Domicile's own page asks: about a shell, or for an application or a
// website.
struct OwnScreenQuestion {
  // Reads what the page sent into the line that answers who asked. Empty when
  // it is no answer.
  using Read = base::RepeatingCallback<std::optional<base::DictValue>(
      const base::ListValue&)>;

  OwnScreenQuestion Clone() const;

  // The function the page defines to be asked this.
  std::string_view ask;
  uint32_t id = 0;
  // Who it is about, for the log.
  std::string about;
  base::DictValue page;
  Read read;
  // Whether the user picks files to answer it, so the page may look through
  // their folders. See own_screen_folders.h.
  bool picks_files = false;
  // The line for when the user never saw it, which allows nothing.
  base::DictValue unanswered;
};

inline constexpr std::string_view kAskAboutShell = "askAboutShell";
inline constexpr std::string_view kAskForApp = "askForApp";
inline constexpr std::string_view kAskForSite = "askForSite";

OwnScreenQuestion AboutShell(wire::ShellQuestion question);

// What the `ask_for_app` line `line` asks. The page parses it, and answers with
// `[id, answer]`, a `PortalAnswer`. Empty for one with no request or id.
std::optional<OwnScreenQuestion> ForApp(base::DictValue line);

// What the website at `origin` asks to use, each named as the SDK's
// `WEBVIEW_PERMISSIONS` has it. The page answers `[id, "allow"]` or
// `[id, "deny"]`.
OwnScreenQuestion ForSite(uint32_t id,
                          const std::string& origin,
                          base::ListValue permissions);

// Which files the website at `origin` gets or saves to. `files` is what its
// file dialog needs, as the page's `site-request.ts` has it. The page answers
// `[id, [path, …]]` or `[id, "cancel"]`.
OwnScreenQuestion ForSiteFiles(uint32_t id,
                               const std::string& origin,
                               base::DictValue files);

// What the page's `site-request.ts` calls each question `ForSitePrompt` asks.
// A device's choice is its id. A link's is 1 to open such links unasked from
// then on.
inline constexpr std::string_view kSiteDevice = "device";
inline constexpr std::string_view kSiteLink = "link";
inline constexpr std::string_view kSitePrompt = "prompt";

// What the browser asks for the website at `origin`, such as which certificate
// signs the user in. `what` is one of the above, and `asked` is as the page
// reads it. The page answers `[id, "allow", choice, text]` or `[id, "deny"]`.
OwnScreenQuestion ForSitePrompt(uint32_t id,
                                const std::string& origin,
                                std::string_view what,
                                base::DictValue asked);

// Which user name and password signs the user in to the server at `origin`.
// `proxy` is whether it is a proxy, and `secure` is false when others on the
// network could read them. The page answers `[id, "allow", name, password]` or
// `[id, "deny"]`.
OwnScreenQuestion ForSiteSignIn(uint32_t id,
                                const std::string& origin,
                                bool proxy,
                                bool secure);

// How the user signs in to the website at `origin` with an account, as one step
// of its "Sign in with" request. `step` is as the page's `site-request.ts` has
// it. The page answers `[id, action, index]`, as `mojom::WebViewIdentityAction`
// has them: "choose" an account, "sign-in-to-provider", "more-details" or
// "dismiss".
OwnScreenQuestion ForSiteIdentity(uint32_t id,
                                  const std::string& origin,
                                  base::DictValue step);

// Whether the user allowed a website what it asked, from the line that answers
// `ForSite`. Empty when they never saw the question.
std::optional<bool> SiteAllowed(const base::DictValue& line);

// The paths the user picked, from the line that answers `ForSiteFiles`. Empty
// when they canceled, or never saw the question.
std::optional<std::vector<std::string>> SiteFiles(const base::DictValue& line);

// The entry the user picked and what they typed, for the prompts that take one.
struct SitePromptAccepted {
  int choice = 0;
  std::string text;
};

// The user's yes, from the line that answers `ForSitePrompt`. Empty when they
// said no, or never saw the question.
std::optional<SitePromptAccepted> SitePromptAnswer(const base::DictValue& line);

struct SiteCredentials {
  std::string username;
  std::string password;
};

// What the user signs in with, from the line that answers `ForSiteSignIn`.
// Empty when they canceled, or never saw the question.
std::optional<SiteCredentials> SiteSignInAnswer(const base::DictValue& line);

struct SiteIdentityAnswered {
  mojom::WebViewIdentityAction action = mojom::WebViewIdentityAction::kNone;
  int32_t index = 0;
};

// The user's answer, from the line that answers `ForSiteIdentity`. `kNone` when
// they never saw the question.
SiteIdentityAnswered SiteIdentityAnswer(const base::DictValue& line);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_OWN_SCREEN_ANSWER_H_
