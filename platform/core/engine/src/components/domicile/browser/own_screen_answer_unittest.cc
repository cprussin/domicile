// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/own_screen_answer.h"

#include <optional>
#include <string>
#include <string_view>
#include <vector>
#include <utility>

#include "base/json/json_reader.h"
#include "base/test/values_test_util.h"
#include "base/values.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

wire::ShellQuestion Harbor() {
  return {.everyday = std::vector<std::string>{"sound", "search-files"},
          .first_use = true,
          .id = 7,
          .name = "Harbor",
          .permissions = {{.permission = "screen", .reason = "To record"},
                          {.permission = "programs"}},
          .shell = "github:harbor/shell"};
}

std::optional<wire::ShellAnswer> Answered(std::string_view args) {
  return AnswerFromPage(base::test::ParseJsonList(args), Harbor());
}

TEST(OwnScreenAnswerTest, ThePageReadsTheWholeQuestion) {
  EXPECT_EQ(QuestionForPage(Harbor()), base::test::ParseJsonDict(R"({
    "id": 7,
    "name": "Harbor",
    "shell": "github:harbor/shell",
    "firstUse": true,
    "starting": false,
    "permissions": [
      {"permission": "screen", "reason": "To record"},
      {"permission": "programs"}
    ],
    "everyday": ["sound", "search-files"]
  })"));
}

TEST(OwnScreenAnswerTest, ARunningShellsQuestionHasNothingEveryday) {
  wire::ShellQuestion question = Harbor();
  question.everyday.reset();
  EXPECT_EQ(*QuestionForPage(question).FindList("everyday"),
            base::ListValue());
}

TEST(OwnScreenAnswerTest, ThePageReadsWhoPublishedTheShell) {
  wire::ShellQuestion question = Harbor();
  EXPECT_FALSE(QuestionForPage(question).contains("publisher"));
  question.publisher = wire::ShellPublisher{
      .repository = "https://github.com/harborline/harbor-shell"};
  EXPECT_EQ(
      *QuestionForPage(question).FindDict("publisher"),
      base::test::ParseJsonDict(
          R"({"repository": "https://github.com/harborline/harbor-shell"})"));
  // Nobody can tell who did.
  question.publisher = wire::ShellPublisher{};
  EXPECT_EQ(*QuestionForPage(question).FindDict("publisher"),
            base::DictValue());
}

TEST(OwnScreenAnswerTest, ThePageReadsWhyTheShellWasTakenDown) {
  wire::ShellQuestion question = Harbor();
  EXPECT_FALSE(QuestionForPage(question).contains("takenDown"));
  question.taken_down = "It copied.";
  EXPECT_EQ(*QuestionForPage(question).FindString("takenDown"), "It copied.");
}

TEST(OwnScreenAnswerTest, AgreeingAllowsWhatIsSwitchedOn) {
  EXPECT_EQ(Answered(R"([7, "agreed", ["screen"]])"),
            wire::ShellAnswer(wire::ShellAnswerAgreed{.allowed = {"screen"}}));
  EXPECT_EQ(Answered(R"([7, "agreed", []])"),
            wire::ShellAnswer(wire::ShellAnswerAgreed{}));
}

TEST(OwnScreenAnswerTest, DecliningAllowsNothing) {
  EXPECT_EQ(Answered(R"([7, "declined"])"),
            wire::ShellAnswer(wire::ShellAnswerDeclined{}));
}

TEST(OwnScreenAnswerTest, APermissionNobodyAskedForIsNoAnswer) {
  EXPECT_EQ(Answered(R"([7, "agreed", ["screen", "files"]])"), std::nullopt);
  // Running the shell allows it already.
  EXPECT_EQ(Answered(R"([7, "agreed", ["sound"]])"), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnotherQuestionsAnswerIsNoAnswer) {
  EXPECT_EQ(Answered(R"([6, "agreed", ["screen"]])"), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswer) {
  for (const std::string_view args :
       {"[]", "[7]", "[7, 1]", R"([7, "agreed"])", R"([7, "agreed", "screen"])",
        R"([7, "agreed", [1]])", R"([7, "unanswered"])"}) {
    EXPECT_EQ(Answered(args), std::nullopt) << args;
  }
}

TEST(OwnScreenAnswerTest, AQuestionAboutAShellIsAnsweredInTheCompositorsWords) {
  const OwnScreenQuestion question = AboutShell(Harbor());
  EXPECT_EQ(question.ask, kAskAboutShell);
  EXPECT_EQ(question.page, QuestionForPage(Harbor()));
  EXPECT_EQ(
      question.read.Run(base::test::ParseJsonList(R"([7, "declined"])")),
      base::test::ParseJsonDict(
          R"({"type": "answer_about_shell", "id": 7,
              "answer": {"kind": "declined"}})"));
  EXPECT_EQ(question.read.Run(base::ListValue()), std::nullopt);
  EXPECT_EQ(question.unanswered,
            base::test::ParseJsonDict(
                R"({"type": "answer_about_shell", "id": 7,
                    "answer": {"kind": "unanswered"}})"));
}

TEST(OwnScreenAnswerTest, AnApplicationGetsThePagesAnswer) {
  constexpr std::string_view kRequest =
      R"({"asker": "Call", "request":
          {"id": 3, "app_id": "org.example.Call", "kind": "usb"}})";
  const std::optional<OwnScreenQuestion> question =
      ForApp(base::test::ParseJsonDict(kRequest));
  ASSERT_TRUE(question);
  EXPECT_EQ(question->ask, kAskForApp);
  EXPECT_EQ(question->id, 3u);
  EXPECT_EQ(question->about, "org.example.Call");
  EXPECT_EQ(question->page, base::test::ParseJsonDict(kRequest));
  EXPECT_EQ(
      question->read.Run(base::test::ParseJsonList(R"([3, {"kind": "access"}])")),
      base::test::ParseJsonDict(
          R"({"type": "answer_for_app", "id": 3, "answer": {"kind": "access"}})"));
  EXPECT_EQ(question->unanswered,
            base::test::ParseJsonDict(
                R"({"type": "answer_for_app", "id": 3,
                    "answer": {"kind": "refused"}})"));
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerForAnApplication) {
  const std::optional<OwnScreenQuestion> question =
      ForApp(base::test::ParseJsonDict(R"({"request": {"id": 3}})"));
  ASSERT_TRUE(question);
  for (const std::string_view args :
       {"[]", "[3]", R"([3, "access"])", "[3, {}]",
        R"([4, {"kind": "access"}])"}) {
    EXPECT_EQ(question->read.Run(base::test::ParseJsonList(args)), std::nullopt)
        << args;
  }
  EXPECT_FALSE(ForApp(base::test::ParseJsonDict(R"({"request": {"kind": "usb"}})")));
}

TEST(OwnScreenAnswerTest, OnlyAFileDialogLooksThroughFolders) {
  EXPECT_TRUE(ForApp(base::test::ParseJsonDict(
                         R"({"request": {"id": 3, "kind": "file_chooser"}})"))
                  ->picks_files);
  EXPECT_FALSE(ForApp(base::test::ParseJsonDict(
                          R"({"request": {"id": 3, "kind": "usb"}})"))
                   ->picks_files);
  EXPECT_FALSE(AboutShell(Harbor()).picks_files);
}

OwnScreenQuestion Meet() {
  base::ListValue permissions;
  permissions.Append("camera");
  permissions.Append("microphone");
  return ForSite(3, "https://meet.example.com/", std::move(permissions));
}

TEST(OwnScreenAnswerTest, ThePageReadsWhatAWebsiteAsks) {
  EXPECT_EQ(Meet().ask, kAskForSite);
  EXPECT_EQ(Meet().page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://meet.example.com/",
    "permissions": ["camera", "microphone"]
  })"));
}

TEST(OwnScreenAnswerTest, AWebsiteIsAllowedOnlyWhatTheUserAllowed) {
  const OwnScreenQuestion question = Meet();
  EXPECT_EQ(SiteAllowed(*question.read.Run(
                base::test::ParseJsonList(R"([3, "allow"])"))),
            true);
  EXPECT_EQ(SiteAllowed(*question.read.Run(
                base::test::ParseJsonList(R"([3, "deny"])"))),
            false);
  EXPECT_EQ(SiteAllowed(question.unanswered), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerForAWebsite) {
  for (const std::string_view args :
       {"[]", "[3]", "[3, true]", R"([2, "allow"])", R"([3, "agreed"])",
        R"([3, {"kind": "allow"}])"}) {
    EXPECT_EQ(Meet().read.Run(base::test::ParseJsonList(args)), std::nullopt)
        << args;
  }
}

OwnScreenQuestion Upload() {
  return ForSiteFiles(3, "https://mail.example.com/",
                      base::DictValue().Set("mode", "open-multiple"));
}

TEST(OwnScreenAnswerTest, ThePageReadsWhichFilesAWebsiteAsksFor) {
  EXPECT_EQ(Upload().ask, kAskForSite);
  EXPECT_TRUE(Upload().picks_files);
  EXPECT_EQ(Upload().page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://mail.example.com/",
    "files": {"mode": "open-multiple"}
  })"));
}

TEST(OwnScreenAnswerTest, AWebsiteGetsOnlyTheFilesTheUserPicked) {
  const OwnScreenQuestion question = Upload();
  EXPECT_EQ(SiteFiles(*question.read.Run(
                base::test::ParseJsonList(R"([3, ["/a", "/b"]])"))),
            (std::vector<std::string>{"/a", "/b"}));
  EXPECT_EQ(SiteFiles(*question.read.Run(
                base::test::ParseJsonList(R"([3, "cancel"])"))),
            std::nullopt);
  EXPECT_EQ(SiteFiles(question.unanswered), std::nullopt);
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerAboutFiles) {
  for (const std::string_view args :
       {"[]", "[3]", "[3, []]", R"([3, "/a"])", R"([3, ["/a", 1]])",
        R"([2, ["/a"]])", R"([3, "allow"])"}) {
    EXPECT_EQ(Upload().read.Run(base::test::ParseJsonList(args)), std::nullopt)
        << args;
  }
}

OwnScreenQuestion Certificate() {
  return ForSitePrompt(3, "https://example.com/", kSitePrompt,
                       base::DictValue().Set("kind", "client-certificate"));
}

TEST(OwnScreenAnswerTest, ThePageReadsWhatTheBrowserAsksForAWebsite) {
  EXPECT_EQ(Certificate().ask, kAskForSite);
  EXPECT_FALSE(Certificate().picks_files);
  EXPECT_EQ(Certificate().page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://example.com/",
    "prompt": {"kind": "client-certificate"}
  })"));
}

TEST(OwnScreenAnswerTest, APromptHearsWhatTheUserPickedAndTyped) {
  const OwnScreenQuestion question = Certificate();
  const std::optional<SitePromptAccepted> accepted =
      SitePromptAnswer(*question.read.Run(
          base::test::ParseJsonList(R"([3, "allow", 1, "0000"])")));
  ASSERT_TRUE(accepted);
  EXPECT_EQ(accepted->choice, 1);
  EXPECT_EQ(accepted->text, "0000");
  EXPECT_FALSE(SitePromptAnswer(
      *question.read.Run(base::test::ParseJsonList(R"([3, "deny"])"))));
  EXPECT_FALSE(SitePromptAnswer(question.unanswered));
}

TEST(OwnScreenAnswerTest, AWebsiteGetsTheDeviceTheUserPicked) {
  const OwnScreenQuestion question =
      ForSitePrompt(3, "https://example.com/", kSiteDevice,
                    base::DictValue().Set("title", "Pick a USB device"));
  EXPECT_EQ(question.page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://example.com/",
    "device": {"title": "Pick a USB device"}
  })"));
  const std::optional<SitePromptAccepted> accepted = SitePromptAnswer(
      *question.read.Run(base::test::ParseJsonList(R"([3, "allow", 2, ""])")));
  ASSERT_TRUE(accepted);
  EXPECT_EQ(accepted->choice, 2);
  EXPECT_FALSE(SitePromptAnswer(
      *question.read.Run(base::test::ParseJsonList(R"([3, "deny"])"))));
  EXPECT_FALSE(SitePromptAnswer(question.unanswered));
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerToAPrompt) {
  for (const std::string_view args :
       {"[]", "[3]", R"([3, "allow"])", R"([3, "allow", 1])",
        R"([3, "allow", "1", ""])", R"([3, "allow", 1, 2])",
        R"([2, "deny"])", R"([3, "yes", 0, ""])"}) {
    EXPECT_EQ(Certificate().read.Run(base::test::ParseJsonList(args)),
              std::nullopt)
        << args;
  }
}

OwnScreenQuestion SignIn() {
  return ForSiteSignIn(3, "https://router.example/", /*proxy=*/false,
                       /*secure=*/true);
}

TEST(OwnScreenAnswerTest, AWebsiteGetsTheNameAndPasswordTheUserTyped) {
  EXPECT_EQ(SignIn().page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://router.example/",
    "signIn": {"proxy": false, "secure": true}
  })"));
  const std::optional<SiteCredentials> credentials =
      SiteSignInAnswer(*SignIn().read.Run(
          base::test::ParseJsonList(R"([3, "allow", "ada", ""])")));
  ASSERT_TRUE(credentials);
  EXPECT_EQ(credentials->username, "ada");
  EXPECT_EQ(credentials->password, "");
  EXPECT_FALSE(SiteSignInAnswer(
      *SignIn().read.Run(base::test::ParseJsonList(R"([3, "deny"])"))));
  EXPECT_FALSE(SiteSignInAnswer(SignIn().unanswered));
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerToASignIn) {
  for (const std::string_view args :
       {"[]", "[3]", R"([3, "allow"])", R"([3, "allow", "ada"])",
        R"([3, "allow", 1, "x"])", R"([3, "allow", "ada", 1])",
        R"([2, "deny"])", R"([3, "yes", "ada", "x"])"}) {
    EXPECT_EQ(SignIn().read.Run(base::test::ParseJsonList(args)), std::nullopt)
        << args;
  }
}

OwnScreenQuestion Accounts() {
  return ForSiteIdentity(3, "https://news.example/",
                         base::DictValue().Set("step", "accounts"));
}

TEST(OwnScreenAnswerTest, AWebsiteSignsInWithTheAccountTheUserChose) {
  EXPECT_EQ(Accounts().page, base::test::ParseJsonDict(R"({
    "id": 3,
    "origin": "https://news.example/",
    "identity": {"step": "accounts"}
  })"));
  const SiteIdentityAnswered chosen = SiteIdentityAnswer(
      *Accounts().read.Run(base::test::ParseJsonList(R"([3, "choose", 1])")));
  EXPECT_EQ(chosen.action, mojom::WebViewIdentityAction::kChoose);
  EXPECT_EQ(chosen.index, 1);
  EXPECT_EQ(SiteIdentityAnswer(Accounts().unanswered).action,
            mojom::WebViewIdentityAction::kNone);
}

TEST(OwnScreenAnswerTest, AnythingElseIsNoAnswerToAnAccountStep) {
  for (const std::string_view args :
       {"[]", "[3]", R"([3, "choose"])", R"([3, "choose", "1"])",
        R"([3, "none", 0])", R"([2, "choose", 0])", "[3, 1, 0]"}) {
    EXPECT_EQ(Accounts().read.Run(base::test::ParseJsonList(args)),
              std::nullopt)
        << args;
  }
}

}  // namespace
}  // namespace domicile
