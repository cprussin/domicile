// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/debug_pipe_rules.h"

#include <algorithm>
#include <optional>
#include <utility>

#include "base/check.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/strings/strcat.h"
#include "components/domicile/browser/command_protocol.h"
#include "url/gurl.h"
#include "url/url_constants.h"

namespace domicile {
namespace {

// What the browser's own session sends.
//
// Left out on purpose: Browser.setDownloadBehavior, which would move the
// user's own downloads, and Storage's cookie methods, which reach every site's.
constexpr std::string_view kBrowserMethods[] = {
    "Browser.getVersion",       "Browser.grantPermissions",
    "Browser.resetPermissions", "Browser.setPermission",
    "Target.closeTarget",       "Target.createTarget",
    "Target.detachFromTarget",  "Target.getTargetInfo",
    "Target.setAutoAttach",
};

// The domains a page's session sends whole. The pipe's client is trusted, as
// attaching to the browser needs, so a method here must stay in its page even
// for a trusted client. Domains with any that don't are in kPageMethods.
// CacheStorage, DOMStorage and IndexedDB take an origin, but answer only for
// one a frame of the page has.
constexpr std::string_view kPageDomains[] = {
    "Accessibility",
    "Animation",
    "Audits",
    "CSS",
    "CacheStorage",
    "Console",
    "DOM",
    "DOMDebugger",
    "DOMSnapshot",
    "DOMStorage",
    "Debugger",
    "DeviceOrientation",
    "EventBreakpoints",
    "Fetch",
    "HeapProfiler",
    "IO",
    "IndexedDB",
    "Inspector",
    "Log",
    "Media",
    "Overlay",
    "Performance",
    "PerformanceTimeline",
    "Profiler",
    "Runtime",
    "Schema",
    "WebAudio",
    "WebAuthn",
};

// What a page's session sends of the other domains.
//
// Left out on purpose: Page.startScreenRecording, which records the desk
// around the page; Page.setDownloadBehavior and the Network and Storage
// methods that clear, set cookies or read another site's, which reach the
// whole profile; and Security.setIgnoreCertificateErrors, whose exceptions the
// profile keeps after the script.
constexpr std::string_view kPageMethods[] = {
    "Browser.getVersion",
    "Emulation.clearDeviceMetricsOverride",
    "Emulation.clearGeolocationOverride",
    "Emulation.setAutoDarkModeOverride",
    "Emulation.setCPUThrottlingRate",
    "Emulation.setDefaultBackgroundColorOverride",
    "Emulation.setDeviceMetricsOverride",
    "Emulation.setEmulatedMedia",
    "Emulation.setEmulatedVisionDeficiency",
    "Emulation.setFocusEmulationEnabled",
    "Emulation.setGeolocationOverride",
    "Emulation.setIdleOverride",
    "Emulation.clearIdleOverride",
    "Emulation.setLocaleOverride",
    "Emulation.setScriptExecutionDisabled",
    "Emulation.setScrollbarsHidden",
    "Emulation.setTimezoneOverride",
    "Emulation.setTouchEmulationEnabled",
    "Emulation.setUserAgentOverride",
    "Input.cancelDragging",
    "Input.dispatchDragEvent",
    "Input.dispatchKeyEvent",
    "Input.dispatchMouseEvent",
    "Input.dispatchTouchEvent",
    "Input.imeSetComposition",
    "Input.insertText",
    "Input.setInterceptDrags",
    "Input.synthesizePinchGesture",
    "Input.synthesizeScrollGesture",
    "Input.synthesizeTapGesture",
    "Network.disable",
    "Network.emulateNetworkConditions",
    "Network.enable",
    "Network.getCookies",
    "Network.getRequestPostData",
    "Network.getResponseBody",
    "Network.setBlockedURLs",
    "Network.setBypassServiceWorker",
    "Network.setCacheDisabled",
    "Network.setExtraHTTPHeaders",
    "Network.setUserAgentOverride",
    "Page.addScriptToEvaluateOnNewDocument",
    "Page.bringToFront",
    "Page.captureScreenshot",
    "Page.captureSnapshot",
    "Page.close",
    "Page.createIsolatedWorld",
    "Page.disable",
    "Page.enable",
    "Page.getAppManifest",
    "Page.getFrameTree",
    "Page.getLayoutMetrics",
    "Page.getNavigationHistory",
    "Page.getResourceContent",
    "Page.getResourceTree",
    "Page.handleJavaScriptDialog",
    "Page.navigate",
    "Page.navigateToHistoryEntry",
    "Page.printToPDF",
    "Page.reload",
    "Page.removeScriptToEvaluateOnNewDocument",
    "Page.screencastFrameAck",
    "Page.setBypassCSP",
    "Page.setDocumentContent",
    "Page.setInterceptFileChooserDialog",
    "Page.setLifecycleEventsEnabled",
    "Page.startScreencast",
    "Page.stopLoading",
    "Page.stopScreencast",
    "Security.disable",
    "Security.enable",
    "Storage.getStorageKey",
    "Target.closeTarget",
    "Target.detachFromTarget",
    "Target.getTargetInfo",
    "Target.setAutoAttach",
};

// The domains the shell's page takes whole: what reads it.
constexpr std::string_view kShellDomains[] = {
    "Accessibility", "CSS", "DOM", "DOMSnapshot", "Log", "Inspector",
};

// What else the shell's page takes: what Playwright needs to attach, run a
// script, click and type. The desk goes with this page, so nothing that
// leaves, stops, resizes or pictures it any other way.
constexpr std::string_view kShellMethods[] = {
    "Browser.getVersion",
    "Emulation.setEmulatedMedia",
    "Emulation.setFocusEmulationEnabled",
    "Input.dispatchKeyEvent",
    "Input.dispatchMouseEvent",
    "Input.dispatchTouchEvent",
    "Input.insertText",
    "Network.disable",
    "Network.enable",
    "Page.addScriptToEvaluateOnNewDocument",
    "Page.captureScreenshot",
    "Page.createIsolatedWorld",
    "Page.disable",
    "Page.enable",
    "Page.getFrameTree",
    "Page.getLayoutMetrics",
    "Page.removeScriptToEvaluateOnNewDocument",
    "Page.setLifecycleEventsEnabled",
    "Runtime.addBinding",
    "Runtime.awaitPromise",
    "Runtime.callFunctionOn",
    "Runtime.disable",
    "Runtime.enable",
    "Runtime.evaluate",
    "Runtime.getProperties",
    "Runtime.releaseObject",
    "Runtime.releaseObjectGroup",
    "Runtime.removeBinding",
    "Runtime.runIfWaitingForDebugger",
    "Target.detachFromTarget",
    "Target.getTargetInfo",
    "Target.setAutoAttach",
};

// What a page may be waiting on the script for.
constexpr std::string_view kAnswers[] = {
    "Fetch.continueRequest",
    "Fetch.continueResponse",
    "Fetch.continueWithAuth",
    "Fetch.disable",
    "Fetch.failRequest",
    "Page.handleJavaScriptDialog",
    "Runtime.runIfWaitingForDebugger",
    "Target.detachFromTarget",
};

// What changes the request or response it lets go.
constexpr std::string_view kOverrides[] = {
    "binaryResponseHeaders", "headers",         "method",         "postData",
    "responseCode",          "responseHeaders", "responsePhrase", "url",
};

// The method's domain: what comes before its dot. Empty without one.
std::string_view DomainOf(std::string_view method) {
  const size_t dot = method.find('.');
  return dot == std::string_view::npos ? std::string_view()
                                       : method.substr(0, dot);
}

bool Goes(DebugTarget target, std::string_view method) {
  switch (target) {
    case DebugTarget::kBrowser:
      return std::ranges::contains(kBrowserMethods, method);
    case DebugTarget::kPage:
      return std::ranges::contains(kPageDomains, DomainOf(method)) ||
             std::ranges::contains(kPageMethods, method);
    case DebugTarget::kShell:
      return std::ranges::contains(kShellDomains, DomainOf(method)) ||
             std::ranges::contains(kShellMethods, method);
  }
}

std::string_view NameOf(DebugTarget target) {
  switch (target) {
    case DebugTarget::kBrowser:
      return "the browser";
    case DebugTarget::kPage:
      return "a page";
    case DebugTarget::kShell:
      return "the shell's page";
  }
}

std::string Written(base::DictValue message) {
  std::string json;
  // Holds only what JSON parsed into or this file set, so a failure is a bug.
  CHECK(base::JSONWriter::Write(message, &json));
  return json;
}

base::DictValue Refusal(std::string_view why) {
  base::DictValue error;
  // The code DevTools' own server errors carry.
  error.Set("code", -32000);
  error.Set("message", why);
  return error;
}

base::DictValue AnswerTo(int id, const std::string& session) {
  base::DictValue answer;
  answer.Set("id", id);
  if (!session.empty()) {
    answer.Set("sessionId", session);
  }
  return answer;
}

}  // namespace

bool ScriptMayLoad(const GURL& url) {
  return url.SchemeIsHTTPOrHTTPS() || url.SchemeIs(url::kDataScheme) ||
         url.IsAboutBlank();
}

base::expected<DebugMessage, std::string> ReadDebugMessage(
    std::string_view line) {
  std::optional<base::DictValue> read =
      base::JSONReader::ReadDict(line, base::JSON_PARSE_RFC);
  if (!read.has_value()) {
    return base::unexpected("a message is one line holding a JSON object");
  }
  const std::optional<int> id = read->FindInt("id");
  if (!id.has_value() || *id <= kDebugPipesFirstId) {
    return base::unexpected("a message has an \"id\", a whole number");
  }
  std::string* method = read->FindString("method");
  if (method == nullptr) {
    return base::unexpected("a message has a \"method\"");
  }
  DebugMessage message;
  message.id = *id;
  message.method = std::move(*method);
  if (base::Value* session = read->Find("sessionId")) {
    if (!session->is_string()) {
      return base::unexpected("\"sessionId\" is a string, or left out");
    }
    message.session = std::move(*session).TakeString();
  }
  if (base::Value* params = read->Find("params")) {
    if (!params->is_dict()) {
      return base::unexpected("\"params\" is an object, or left out");
    }
    message.params = std::move(*params).TakeDict();
  }
  return message;
}

std::string WriteDebugMessage(const DebugMessage& message) {
  base::DictValue written = AnswerTo(message.id, message.session);
  written.Set("method", message.method);
  written.Set("params", message.params.Clone());
  return Written(std::move(written));
}

base::expected<DebugVerdict, std::string> JudgeDebugMessage(
    DebugTarget target,
    const DebugMessage& message) {
  const std::string& method = message.method;
  const base::DictValue& params = message.params;
  if (!Goes(target, method)) {
    return base::unexpected(
        base::StrCat({"\"", method, "\" is refused on ", NameOf(target),
                      "; docs/PLAYWRIGHT.md says what a script reaches"}));
  }
  if (params.contains("browserContextId")) {
    return base::unexpected(base::StrCat(
        {method,
         " takes no \"browserContextId\": a script gets the desk's "
         "own pages, not a context of its own"}));
  }
  if (method == "Target.setAutoAttach") {
    if (params.contains("filter")) {
      return base::unexpected("Target.setAutoAttach takes no \"filter\"");
    }
    if (!params.FindBool("flatten").value_or(false)) {
      return base::unexpected("Target.setAutoAttach needs \"flatten\": true");
    }
  }
  if (method == "Target.getTargetInfo" && params.contains("targetId")) {
    return base::unexpected(
        "Target.getTargetInfo answers for the session it is sent on: leave "
        "out \"targetId\"");
  }
  if ((method == "Browser.grantPermissions" ||
       method == "Browser.setPermission") &&
      params.FindString("origin") == nullptr) {
    return base::unexpected(base::StrCat(
        {method, " needs an \"origin\": without one, every site gets it"}));
  }
  if (method == "Page.navigate" || method == "Target.createTarget") {
    const std::string* url = params.FindString("url");
    if (url == nullptr || !ScriptMayLoad(GURL(*url))) {
      return base::unexpected(base::StrCat(
          {method,
           " takes a \"url\" that is an http, https or data address, "
           "or about:blank"}));
    }
  }
  if (method == "Network.getCookies" && params.contains("urls")) {
    return base::unexpected(
        "Network.getCookies answers for the page it is sent on: leave out "
        "\"urls\"");
  }
  // A picture not from the page's own surface is of the screen where the page
  // is, whatever is there.
  if (method == "Page.captureScreenshot" &&
      !params.FindBool("fromSurface").value_or(true)) {
    return base::unexpected(
        "Page.captureScreenshot pictures the page's own surface: leave out "
        "\"fromSurface\"");
  }
  // With one, a key the page doesn't use goes on to the desk, as a chord that
  // acts on the window the user is in.
  if (method == "Input.dispatchKeyEvent" &&
      params.contains("nativeVirtualKeyCode")) {
    return base::unexpected(
        "Input.dispatchKeyEvent takes no \"nativeVirtualKeyCode\": keys stay "
        "in the page");
  }
  if (method == "Target.createTarget") {
    return DebugVerdict::kOpenWindow;
  }
  if (method == "Target.closeTarget") {
    return DebugVerdict::kCloseWindow;
  }
  if (method == "Page.bringToFront") {
    return DebugVerdict::kNameWindow;
  }
  if (method == "Page.navigateToHistoryEntry") {
    return DebugVerdict::kOpenHistoryEntry;
  }
  return DebugVerdict::kSend;
}

bool PassesDeskLock(const DebugMessage& message) {
  if (!std::ranges::contains(kAnswers, message.method)) {
    return false;
  }
  // Dismissed, not answered: accepting may confirm what the page asks.
  if (message.method == "Page.handleJavaScriptDialog" &&
      message.params.FindBool("accept").value_or(true)) {
    return false;
  }
  const std::string* credentials =
      message.params.FindStringByDottedPath("authChallengeResponse.response");
  return (credentials == nullptr || *credentials != "ProvideCredentials") &&
         std::ranges::none_of(kOverrides, [&message](std::string_view key) {
           return message.params.contains(key);
         });
}

bool SeesOrDrivesPrivate(const DebugMessage& message) {
  return DomainOf(message.method) == "Input" ||
         message.method == "Page.captureScreenshot";
}

bool NeedsPageRunning(const DebugMessage& message) {
  return DomainOf(message.method) == "Input" ||
         message.method == "Runtime.evaluate" ||
         message.method == "Runtime.callFunctionOn" ||
         message.method == "Page.captureScreenshot" ||
         message.method == "Page.navigate" || message.method == "Page.reload";
}

bool ActsForUser(const DebugMessage& message) {
  if (GivesUserActivation(message.method, message.params)) {
    return true;
  }
  if (message.method == "Input.dispatchTouchEvent") {
    const std::string* type = message.params.FindString("type");
    return type != nullptr && *type == "touchStart";
  }
  return (message.method == "Runtime.evaluate" ||
          message.method == "Runtime.callFunctionOn") &&
         message.params.FindBool("userGesture").value_or(false);
}

std::string DebugResult(int id,
                        const std::string& session,
                        base::DictValue result) {
  base::DictValue answer = AnswerTo(id, session);
  answer.Set("result", std::move(result));
  return Written(std::move(answer));
}

std::string DebugError(int id,
                       const std::string& session,
                       std::string_view why) {
  base::DictValue answer = AnswerTo(id, session);
  answer.Set("error", Refusal(why));
  return Written(std::move(answer));
}

std::string DebugAnswerAs(int id, base::DictValue answer) {
  answer.Set("id", id);
  return Written(std::move(answer));
}

std::string DebugLineError(std::string_view why) {
  base::DictValue answer;
  answer.Set("error", Refusal(why));
  return Written(std::move(answer));
}

}  // namespace domicile
