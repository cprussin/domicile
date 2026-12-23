// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_DEBUG_PIPE_RULES_H_
#define COMPONENTS_DOMICILE_BROWSER_DEBUG_PIPE_RULES_H_

#include <string>
#include <string_view>

#include "base/types/expected.h"
#include "base/values.h"

class GURL;

namespace domicile {

// What a `debug_pipe` connection may send: Chrome DevTools Protocol messages
// from a script driving the desk's browser windows, such as Playwright. Which
// pages it reaches is chrome/browser/domicile/domicile_debug_pipe.cc's.
//
// Lists what goes through rather than what doesn't, so a method or a domain
// Chromium adds is refused until it is listed.

// What a message is sent to: the browser itself, a browser window's page (or
// a frame or worker of it), or the shell's page.
enum class DebugTarget { kBrowser, kPage, kShell };

// What to do with a message that goes through.
enum class DebugVerdict {
  // Send it on as it is.
  kSend,
  // Open a browser window: Chromium's own Target.createTarget makes a page no
  // window shows.
  kOpenWindow,
  // Send it on if the page it closes is a browser window's.
  kCloseWindow,
  // Answer with the page's window, and focus nothing: Chromium's own
  // Page.bringToFront moves the user's keyboard. The client puts its seat's in
  // the window instead.
  kNameWindow,
  // Send it on if ScriptMayLoad the entry's address.
  kOpenHistoryEntry,
};

// The ids a client may not use, this one and below: the pipe's own messages
// carry them, down from here, and it reads their answers first.
inline constexpr int kDebugPipesFirstId = -2000000000;

// A message from the client.
struct DebugMessage {
  int id = 0;
  // The session it is sent on; empty for the browser's.
  std::string session;
  std::string method;
  base::DictValue params;
};

// Whether a script may load `url` in a browser window.
bool ScriptMayLoad(const GURL& url);

// Reads one line from the client, or says why it can't.
base::expected<DebugMessage, std::string> ReadDebugMessage(
    std::string_view line);

// `message` as JSON for DevTools. Written afresh, never the client's own text:
// two parsers can read one text two ways, and this one judged it.
std::string WriteDebugMessage(const DebugMessage& message);

// What to do with `message` sent to `target`, or why it is refused.
base::expected<DebugVerdict, std::string> JudgeDebugMessage(
    DebugTarget target,
    const DebugMessage& message);

// Whether `message` goes through while the desk is locked: only what a page
// may be waiting for, which would otherwise hang past the lock, and only as the
// page would have it.
bool PassesDeskLock(const DebugMessage& message);

// Whether `message`, sent to the shell's page, would picture or act on a
// private window the shell shows: input on the shell lands in the window under
// it, or with its keyboard.
bool SeesOrDrivesPrivate(const DebugMessage& message);

// Whether `message` needs its page to run as if shown. A window on a workspace
// nobody is looking at is hidden, and a hidden page runs no frames.
bool NeedsPageRunning(const DebugMessage& message);

// Whether `message` gives its page user activation; see GivesUserActivation in
// command_protocol.h. A script run with `userGesture` does too.
bool ActsForUser(const DebugMessage& message);

// The answer to message `id` sent on `session`: `result`, or an error saying
// `why`.
std::string DebugResult(int id,
                        const std::string& session,
                        base::DictValue result);
std::string DebugError(int id,
                       const std::string& session,
                       std::string_view why);

// DevTools' `answer` to one of the pipe's own messages, as the answer to the
// script's message `id`.
std::string DebugAnswerAs(int id, base::DictValue answer);

// The answer to a line that is no message, so has no id to answer.
std::string DebugLineError(std::string_view why);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_DEBUG_PIPE_RULES_H_
