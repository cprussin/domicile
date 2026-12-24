// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/debug_pipe_rules.h"

#include <string>
#include <string_view>

#include "base/json/json_reader.h"
#include "base/strings/strcat.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "testing/gmock/include/gmock/gmock.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

using ::testing::HasSubstr;

// `method` with `params`, a JSON object.
DebugMessage Message(std::string_view method, std::string_view params = "{}") {
  DebugMessage message;
  message.id = 1;
  message.method = std::string(method);
  message.params =
      base::JSONReader::ReadDict(params, base::JSON_PARSE_RFC).value();
  return message;
}

base::expected<DebugVerdict, std::string> Judge(
    DebugTarget target,
    std::string_view method,
    std::string_view params = "{}") {
  return JudgeDebugMessage(target, Message(method, params));
}

TEST(DebugPipeRulesTest, ReadsAMessage) {
  const auto message = ReadDebugMessage(
      R"({"id":7,"sessionId":"S","method":"Page.enable","params":{"a":1}})");
  ASSERT_TRUE(message.has_value());
  EXPECT_EQ(message->id, 7);
  EXPECT_EQ(message->session, "S");
  EXPECT_EQ(message->method, "Page.enable");
  EXPECT_EQ(message->params.FindInt("a"), 1);
}

TEST(DebugPipeRulesTest, ReadsAMessageForTheBrowserWithoutParams) {
  const auto message =
      ReadDebugMessage(R"({"id":1,"method":"Browser.getVersion"})");
  ASSERT_TRUE(message.has_value());
  EXPECT_EQ(message->session, "");
  EXPECT_TRUE(message->params.empty());
}

TEST(DebugPipeRulesTest, RefusesWhatIsNotAMessage) {
  for (const char* line : {
           "",
           "[]",
           "not json",
           R"({"method":"Page.enable"})",
           R"({"id":1})",
           R"({"id":"1","method":"Page.enable"})",
           R"({"id":1,"method":"Page.enable","params":[]})",
           R"({"id":1,"method":"Page.enable","sessionId":4})",
           // The pipe's own ids.
           R"({"id":-2000000001,"method":"Page.enable"})",
           R"({"id":-2000000000,"method":"Page.enable"})",
       }) {
    EXPECT_FALSE(ReadDebugMessage(line).has_value()) << line;
  }
}

// DevTools reads what was judged, so a text two parsers read two ways can't
// send one method and have another judged.
TEST(DebugPipeRulesTest, WritesTheMessageItReadAndNothingElse) {
  const auto message = ReadDebugMessage(
      R"({"id":7,"method":"Browser.close","method":"Page.enable",)"
      R"("sessionId":"S","extra":true})");
  ASSERT_TRUE(message.has_value());
  EXPECT_EQ(
      base::JSONReader::ReadDict(WriteDebugMessage(*message),
                                 base::JSON_PARSE_RFC),
      base::JSONReader::ReadDict(
          base::StrCat({R"({"id":7,"params":{},"sessionId":"S","method":")",
                        message->method, R"("})"}),
          base::JSON_PARSE_RFC));
  EXPECT_THAT(WriteDebugMessage(Message("Page.enable")),
              ::testing::Not(HasSubstr("sessionId")));
}

// What Playwright sends the browser as it connects.
TEST(DebugPipeRulesTest, SendsWhatConnectingNeeds) {
  EXPECT_EQ(Judge(DebugTarget::kBrowser, "Browser.getVersion"),
            DebugVerdict::kSend);
  EXPECT_EQ(Judge(DebugTarget::kBrowser, "Target.setAutoAttach",
                  R"({"autoAttach":true,"waitForDebuggerOnStart":true,)"
                  R"("flatten":true})"),
            DebugVerdict::kSend);
  EXPECT_EQ(Judge(DebugTarget::kBrowser, "Target.getTargetInfo"),
            DebugVerdict::kSend);
}

TEST(DebugPipeRulesTest, RefusesWhatReachesPastTheDesksPages) {
  for (const char* method : {"Browser.close",
                             "Browser.crash",
                             "Browser.setDownloadBehavior",
                             "Browser.executeBrowserCommand",
                             "Extensions.loadUnpacked",
                             "Fetch.enable",
                             "IO.read",
                             "Memory.getDOMCounters",
                             "Storage.clearCookies",
                             "Storage.getCookies",
                             "Storage.setCookies",
                             "SystemInfo.getInfo",
                             "Target.attachToTarget",
                             "Target.attachToBrowserTarget",
                             "Target.createBrowserContext",
                             "Target.exposeDevToolsProtocol",
                             "Target.getTargets",
                             "Target.sendMessageToTarget",
                             "Target.setDiscoverTargets",
                             "Target.setRemoteLocations",
                             "Tethering.bind",
                             "Tracing.start",
                             "Page.navigate",
                             "Some.newMethod",
                             "nodot",
                             ""}) {
    EXPECT_FALSE(Judge(DebugTarget::kBrowser, method).has_value()) << method;
  }
}

// A page's session reaches the page, and none of the browser's domains it also
// carries.
TEST(DebugPipeRulesTest, SendsAPageItsOwnDomains) {
  for (const char* method :
       {"Accessibility.getFullAXTree", "DOM.setFileInputFiles",
        "Emulation.setFocusEmulationEnabled", "Fetch.enable",
        "Input.dispatchMouseEvent", "Inspector.enable", "Log.enable",
        "Network.enable", "Network.getCookies", "Page.enable", "Page.reload",
        "Page.captureScreenshot", "Runtime.enable", "Runtime.callFunctionOn"}) {
    EXPECT_EQ(Judge(DebugTarget::kPage, method), DebugVerdict::kSend) << method;
  }
  for (const char* method : {"Browser.close",
                             "Browser.setDownloadBehavior",
                             "Memory.prepareForLeakDetection",
                             "Page.setDownloadBehavior",
                             "Network.clearBrowserCookies",
                             "Network.clearBrowserCache",
                             "Network.deleteCookies",
                             "Network.getAllCookies",
                             "Network.setCookie",
                             "Network.setCookies",
                             "Security.setIgnoreCertificateErrors",
                             "Storage.getCookies",
                             "Storage.setCookies",
                             "Storage.getUsageAndQuota",
                             "Storage.clearCookies",
                             "Storage.clearDataForOrigin",
                             "SystemInfo.getInfo",
                             "Target.attachToTarget",
                             "Target.createTarget",
                             "Target.exposeDevToolsProtocol",
                             "Target.sendMessageToTarget",
                             "Tethering.bind",
                             "Tracing.start",
                             "PWA.install",
                             "Some.newMethod"}) {
    EXPECT_FALSE(Judge(DebugTarget::kPage, method).has_value()) << method;
  }
}

// Messages of a session that isn't flat pass inside other messages, where
// nothing judges them.
TEST(DebugPipeRulesTest, AttachesOnlyToFlatSessions) {
  for (const DebugTarget target :
       {DebugTarget::kBrowser, DebugTarget::kPage, DebugTarget::kShell}) {
    EXPECT_FALSE(Judge(target, "Target.setAutoAttach",
                       R"({"autoAttach":true,"waitForDebuggerOnStart":false})")
                     .has_value());
    EXPECT_FALSE(Judge(target, "Target.setAutoAttach",
                       R"({"autoAttach":true,"waitForDebuggerOnStart":false,)"
                       R"("flatten":true,"filter":[{"type":"tab"}]})")
                     .has_value());
    EXPECT_EQ(Judge(target, "Target.setAutoAttach",
                    R"({"autoAttach":true,"waitForDebuggerOnStart":false,)"
                    R"("flatten":true})"),
              DebugVerdict::kSend);
  }
}

// It would answer about any page there is, private ones too.
TEST(DebugPipeRulesTest, DescribesOnlyTheTargetAsked) {
  EXPECT_FALSE(Judge(DebugTarget::kBrowser, "Target.getTargetInfo",
                     R"({"targetId":"T"})")
                   .has_value());
  EXPECT_FALSE(
      Judge(DebugTarget::kPage, "Target.getTargetInfo", R"({"targetId":"T"})")
          .has_value());
}

// Another browser context is another profile, a private one included.
TEST(DebugPipeRulesTest, RefusesToNameABrowserContext) {
  EXPECT_FALSE(Judge(DebugTarget::kBrowser, "Browser.resetPermissions",
                     R"({"browserContextId":"C"})")
                   .has_value());
  EXPECT_FALSE(Judge(DebugTarget::kBrowser, "Target.createTarget",
                     R"({"url":"about:blank","browserContextId":"C"})")
                   .has_value());
}

TEST(DebugPipeRulesTest, ReadsOnlyThePagesOwnCookies) {
  EXPECT_FALSE(Judge(DebugTarget::kPage, "Network.getCookies",
                     R"({"urls":["https://b.example/"]})")
                   .has_value());
}

// Without an origin, every site in the profile gets them.
TEST(DebugPipeRulesTest, GrantsPermissionsToOneSite) {
  EXPECT_EQ(Judge(DebugTarget::kBrowser, "Browser.grantPermissions",
                  R"({"origin":"https://a.example","permissions":[]})"),
            DebugVerdict::kSend);
  const auto refused = Judge(DebugTarget::kBrowser, "Browser.grantPermissions",
                             R"({"permissions":["geolocation"]})");
  ASSERT_FALSE(refused.has_value());
  EXPECT_THAT(refused.error(), HasSubstr("origin"));
  EXPECT_FALSE(Judge(DebugTarget::kBrowser, "Browser.setPermission",
                     R"({"permission":{},"setting":"granted"})")
                   .has_value());
}

TEST(DebugPipeRulesTest, OpensAndClosesBrowserWindows) {
  EXPECT_EQ(Judge(DebugTarget::kBrowser, "Target.createTarget",
                  R"({"url":"about:blank"})"),
            DebugVerdict::kOpenWindow);
  EXPECT_EQ(
      Judge(DebugTarget::kBrowser, "Target.closeTarget", R"({"targetId":"T"})"),
      DebugVerdict::kCloseWindow);
  EXPECT_EQ(
      Judge(DebugTarget::kPage, "Target.closeTarget", R"({"targetId":"T"})"),
      DebugVerdict::kCloseWindow);
}

TEST(DebugPipeRulesTest, NamesAPagesWindowRatherThanFocusIt) {
  EXPECT_EQ(Judge(DebugTarget::kPage, "Page.bringToFront"),
            DebugVerdict::kNameWindow);
}

TEST(DebugPipeRulesTest, LooksAtAHistoryEntryBeforeGoingToIt) {
  EXPECT_EQ(Judge(DebugTarget::kPage, "Page.navigateToHistoryEntry",
                  R"({"entryId":3})"),
            DebugVerdict::kOpenHistoryEntry);
}

// Not the shell's own addresses, the browser's or a file.
TEST(DebugPipeRulesTest, LoadsOnlyWebAddresses) {
  for (const char* url : {"https://a.example/", "http://localhost:3000/",
                          "about:blank", "data:text/html,hi"}) {
    const std::string params = base::StrCat({R"({"url":")", url, R"("})"});
    EXPECT_EQ(Judge(DebugTarget::kPage, "Page.navigate", params),
              DebugVerdict::kSend)
        << url;
    EXPECT_EQ(Judge(DebugTarget::kBrowser, "Target.createTarget", params),
              DebugVerdict::kOpenWindow)
        << url;
  }
  for (const char* url :
       {"domicile://shell/", "chrome://settings/", "devtools://devtools/",
        "file:///etc/passwd", "chrome-extension://abc/x.html",
        "view-source:https://a.example/", "javascript:alert(1)", "about:srcdoc",
        "nonsense", ""}) {
    const std::string params = base::StrCat({R"({"url":")", url, R"("})"});
    EXPECT_FALSE(Judge(DebugTarget::kPage, "Page.navigate", params).has_value())
        << url;
    EXPECT_FALSE(
        Judge(DebugTarget::kBrowser, "Target.createTarget", params).has_value())
        << url;
  }
  EXPECT_FALSE(Judge(DebugTarget::kPage, "Page.navigate").has_value());
  EXPECT_FALSE(Judge(DebugTarget::kBrowser, "Target.createTarget").has_value());
}

// Playwright's own click, type and evaluate reach the shell's page; what would
// take the desk away from the user doesn't.
TEST(DebugPipeRulesTest, KeepsTheShellsPageUp) {
  for (const char* method :
       {"Page.enable", "Runtime.callFunctionOn", "Input.dispatchMouseEvent",
        "Page.captureScreenshot", "Emulation.setFocusEmulationEnabled"}) {
    EXPECT_EQ(Judge(DebugTarget::kShell, method), DebugVerdict::kSend)
        << method;
  }
  for (const char* method :
       {"Page.reload", "Page.navigateToHistoryEntry", "Page.close",
        "Page.bringToFront", "Page.crash", "Page.setDocumentContent",
        "Page.setWebLifecycleState", "Page.startScreencast", "Page.printToPDF",
        "Page.captureSnapshot", "Debugger.enable", "Runtime.terminateExecution",
        "Debugger.pause", "Emulation.setDeviceMetricsOverride",
        "Emulation.setScriptExecutionDisabled",
        "Emulation.setVirtualTimePolicy"}) {
    EXPECT_FALSE(Judge(DebugTarget::kShell, method).has_value()) << method;
  }
  EXPECT_FALSE(Judge(DebugTarget::kShell, "Page.navigate",
                     R"({"url":"https://a.example/"})")
                   .has_value());
  EXPECT_FALSE(
      Judge(DebugTarget::kShell, "Target.closeTarget", R"({"targetId":"T"})")
          .has_value());
}

// A page waiting on the script would otherwise hang past the lock.
TEST(DebugPipeRulesTest, ALockedDeskOnlyLetsPagesGo) {
  EXPECT_TRUE(PassesDeskLock(Message("Runtime.runIfWaitingForDebugger")));
  EXPECT_TRUE(PassesDeskLock(Message("Target.detachFromTarget")));
  EXPECT_TRUE(PassesDeskLock(Message("Fetch.continueRequest")));
  EXPECT_TRUE(PassesDeskLock(Message(
      "Fetch.continueWithAuth",
      R"({"requestId":"R","authChallengeResponse":{"response":"Default"}})")));
  EXPECT_TRUE(PassesDeskLock(
      Message("Page.handleJavaScriptDialog", R"({"accept":false})")));
  EXPECT_FALSE(PassesDeskLock(
      Message("Page.handleJavaScriptDialog", R"({"accept":true})")));
  EXPECT_FALSE(PassesDeskLock(Message("Fetch.fulfillRequest")));
  EXPECT_FALSE(PassesDeskLock(Message(
      "Fetch.continueRequest", R"({"requestId":"R","url":"https://b.x/"})")));
  EXPECT_FALSE(PassesDeskLock(Message(
      "Fetch.continueResponse", R"({"requestId":"R","responseCode":200})")));
  EXPECT_FALSE(PassesDeskLock(Message(
      "Fetch.continueWithAuth",
      R"({"authChallengeResponse":{"response":"ProvideCredentials"}})")));
  EXPECT_FALSE(PassesDeskLock(Message("Fetch.enable")));
  EXPECT_FALSE(PassesDeskLock(Message("Runtime.evaluate")));
  EXPECT_FALSE(PassesDeskLock(Message("Browser.getVersion")));
}

// A script's client is trusted, so DevTools would let it picture or record the
// screen around a page, and send the desk a chord.
TEST(DebugPipeRulesTest, KeepsAPagesScriptInThePage) {
  EXPECT_EQ(Judge(DebugTarget::kPage, "Page.captureScreenshot",
                  R"({"fromSurface":true})"),
            DebugVerdict::kSend);
  for (const DebugTarget target : {DebugTarget::kPage, DebugTarget::kShell}) {
    EXPECT_FALSE(
        Judge(target, "Page.captureScreenshot", R"({"fromSurface":false})")
            .has_value());
    EXPECT_FALSE(Judge(target, "Page.startScreenRecording").has_value());
    EXPECT_FALSE(Judge(target, "Input.dispatchKeyEvent",
                       R"({"type":"keyDown","nativeVirtualKeyCode":24})")
                     .has_value());
    EXPECT_FALSE(Judge(target, "Input.setIgnoreInputEvents").has_value());
    EXPECT_FALSE(Judge(target, "Page.waitForDebugger").has_value());
    EXPECT_FALSE(Judge(target, "Emulation.setVisibleSize").has_value());
    EXPECT_FALSE(Judge(target, "LayerTree.makeSnapshot").has_value());
  }
}

TEST(DebugPipeRulesTest, InputAndPicturesOfTheShellReachWhatItShows) {
  EXPECT_TRUE(SeesOrDrivesPrivate(Message("Input.dispatchMouseEvent")));
  EXPECT_TRUE(SeesOrDrivesPrivate(Message("Input.insertText")));
  EXPECT_TRUE(SeesOrDrivesPrivate(Message("Page.captureScreenshot")));
  EXPECT_FALSE(SeesOrDrivesPrivate(Message("Runtime.evaluate")));
}

TEST(DebugPipeRulesTest, APageRunsOnceItIsDriven) {
  for (const char* method :
       {"Input.dispatchMouseEvent", "Input.insertText", "Runtime.evaluate",
        "Runtime.callFunctionOn", "Page.captureScreenshot", "Page.navigate"}) {
    EXPECT_TRUE(NeedsPageRunning(Message(method))) << method;
  }
  // Attaching alone leaves a hidden page asleep.
  for (const char* method : {"Page.enable", "Runtime.enable", "Network.enable",
                             "Page.addScriptToEvaluateOnNewDocument"}) {
    EXPECT_FALSE(NeedsPageRunning(Message(method))) << method;
  }
}

TEST(DebugPipeRulesTest, APressOrAScriptWithAGestureActsForTheUser) {
  EXPECT_TRUE(ActsForUser(
      Message("Input.dispatchMouseEvent", R"({"type":"mousePressed"})")));
  EXPECT_FALSE(ActsForUser(
      Message("Input.dispatchMouseEvent", R"({"type":"mouseMoved"})")));
  EXPECT_TRUE(ActsForUser(
      Message("Input.dispatchTouchEvent", R"({"type":"touchStart"})")));
  EXPECT_TRUE(ActsForUser(
      Message("Runtime.callFunctionOn", R"({"userGesture":true})")));
  EXPECT_FALSE(ActsForUser(Message("Runtime.evaluate")));
}

TEST(DebugPipeRulesTest, AnswersOnTheSessionAsked) {
  base::DictValue result;
  result.Set("targetId", "T");
  EXPECT_EQ(DebugResult(3, "", std::move(result)),
            R"({"id":3,"result":{"targetId":"T"}})");
  EXPECT_EQ(
      DebugError(4, "S", "no"),
      R"({"error":{"code":-32000,"message":"no"},"id":4,"sessionId":"S"})");
  EXPECT_EQ(DebugAnswerAs(5, base::JSONReader::ReadDict(
                                 R"({"id":-2000000000,"result":{}})",
                                 base::JSON_PARSE_RFC)
                                 .value()),
            R"({"id":5,"result":{}})");
  EXPECT_EQ(DebugLineError("no"),
            R"({"error":{"code":-32000,"message":"no"}})");
}

}  // namespace
}  // namespace domicile
