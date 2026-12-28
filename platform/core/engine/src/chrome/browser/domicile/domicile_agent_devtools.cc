// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_agent_devtools.h"

#include <algorithm>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/callback_list.h"
#include "base/check.h"
#include "base/containers/span.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/logging.h"
#include "base/memory/scoped_refptr.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_view_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/types/expected.h"
#include "chrome/browser/domicile/domicile_agent_input.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_devtools.h"
#include "components/domicile/browser/agent_site.h"
#include "components/domicile/browser/file_choice.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/common/web_view_names.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/devtools_agent_host.h"
#include "content/public/browser/devtools_agent_host_client.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/navigation_entry.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"
#include "url/origin.h"
#include "url/gurl.h"
#include "url/origin.h"
#include "url/url_constants.h"

namespace domicile {
namespace {

// The window an agent names to reach the shell's own page: its bars, panels
// and dialogs.
constexpr char kShellWindow[] = "shell";

// What an agent may not send the shell's page: it reads and clicks the shell,
// and never takes the desk away from it by accident. Runtime.evaluate could
// still reload it; `domicile mcp` sends that to the shell only for an agent
// the user gave the whole desk.
constexpr std::string_view kShellKeeps[] = {
    "Page.navigate", "Page.navigateToHistoryEntry", "Page.reload"};

// The DevTools method that takes a page's picture.
constexpr char kCaptureScreenshot[] = "Page.captureScreenshot";

// The DevTools method that runs script in a page.
constexpr char kEvaluate[] = "Runtime.evaluate";

// The id of the one method a client sends, and of the one it sends first when
// that one needs its answer.
constexpr int kMethodId = 1;
constexpr int kFirstMethodId = 2;

// Presses the element it is called on, unless a click at (x, y) would reach
// it. A text's press is its element's, and an SVG shape's its HTML ancestor's,
// since neither has a click().
constexpr char kPressCovered[] = R"(function(x, y) {
  let element = this;
  while (!(element instanceof HTMLElement)) {
    element = element.parentNode ?? element.host;
    if (!element) {
      throw new Error("the element is no longer on the page");
    }
  }
  const at = element.getRootNode().elementFromPoint(x, y);
  if (at !== null && element.contains(at)) {
    return false;
  }
  element.click();
  return true;
})";

// How long a page has to answer. One that hangs never does.
constexpr base::TimeDelta kPatience = base::Seconds(10);

// What a method refused by a page paused at the dialog it opened says.
constexpr char kPausedAtDialog[] =
    "the page waits on a dialog, which Domicile.dialog reads and "
    "Domicile.answerDialog answers";

// A DevTools client that sends one method, answers with its result, then
// detaches and deletes itself.
class OneMethod : public content::DevToolsAgentHostClient {
 public:
  // `shown` keeps the page drawn until it answers; see
  // SendDevToolsToBrowserWindow.
  OneMethod(scoped_refptr<content::DevToolsAgentHost> host,
            base::ScopedClosureRunner shown,
            DevToolsAnswered answered)
      : host_(std::move(host)),
        shown_(std::move(shown)),
        answered_(std::move(answered)) {}

  OneMethod(const OneMethod&) = delete;
  OneMethod& operator=(const OneMethod&) = delete;

  ~OneMethod() override = default;

  // `method`'s params, from the result of the method sent before it.
  using ParamsFrom =
      base::OnceCallback<base::DictValue(const base::DictValue& result)>;

  void Send(const std::string& method, base::DictValue params) {
    if (Attach(method)) {
      Dispatch(kMethodId, method, std::move(params));
    }
  }

  // Sends `first`, then `method` on the same session, since what one session
  // names, such as an object's id, no other knows.
  void SendAfter(const std::string& first,
                 base::DictValue first_params,
                 const std::string& method,
                 ParamsFrom params) {
    if (Attach(method)) {
      then_ = base::BindOnce(
          [](OneMethod* self, const std::string& method, ParamsFrom params,
             const base::DictValue& result) {
            self->Dispatch(kMethodId, method, std::move(params).Run(result));
          },
          base::Unretained(this), method, std::move(params));
      Dispatch(kFirstMethodId, first, std::move(first_params));
    }
  }

  // Answers once `guest`'s page opens a dialog, which pauses it, so the page
  // never answers. `done` when the method had its effect by then.
  void AnswerOnceDialogOpens(WebViewGuest& guest, bool done) {
    dialog_opened_ = guest.AddDialogOpenedCallback(base::BindRepeating(
        &OneMethod::DialogOpened, base::Unretained(this), done));
  }

  // content::DevToolsAgentHostClient:
  void DispatchProtocolMessage(content::DevToolsAgentHost* host,
                               base::span<const uint8_t> message) override {
    const std::string_view text = base::as_string_view(message);
    // A page's text may end in half a surrogate pair, which a strict parse
    // refuses.
    std::optional<base::DictValue> parsed = base::JSONReader::ReadDict(
        text, base::JSON_PARSE_RFC | base::JSON_REPLACE_INVALID_CHARACTERS);
    if (!parsed) {
      Finish(base::unexpected(base::StrCat(
          {"DevTools sent a message that is not a JSON object: ", text})));
      return;
    }
    const std::optional<int> id = parsed->FindInt("id");
    if (id != kMethodId && id != kFirstMethodId) {
      // An event the method set off; only its answer matters.
      return;
    }
    if (const base::DictValue* error = parsed->FindDict("error")) {
      const std::string* why = error->FindString("message");
      Finish(base::unexpected(
          why != nullptr ? *why : std::string("the method failed")));
      return;
    }
    base::DictValue* result = parsed->FindDict("result");
    if (id == kFirstMethodId) {
      std::move(then_).Run(result != nullptr ? std::move(*result)
                                          : base::DictValue());
      return;
    }
    Finish(base::ok(result != nullptr ? std::move(*result)
                                      : base::DictValue()));
  }

  void AgentHostClosed(content::DevToolsAgentHost* host) override {
    attached_ = false;
    Finish(base::unexpected("the window's page closed before it answered"));
  }

  // An agent drives the page and nothing past it.
  bool MayReadLocalFiles() override { return false; }
  bool MayWriteLocalFiles() override { return false; }
  bool IsTrusted() override { return false; }
  bool AllowUnsafeOperations() override { return false; }

 private:
  void DialogOpened(bool done) {
    if (done) {
      Finish(base::ok(base::DictValue()));
    } else {
      Finish(base::unexpected(kPausedAtDialog));
    }
  }

  // Attaches to the page and starts the wait for `method`'s answer, or
  // refuses.
  bool Attach(const std::string& method) {
    if (!host_->AttachClient(this)) {
      Finish(base::unexpected(
          "DevTools could not attach to the window's page"));
      return false;
    }
    attached_ = true;
    timeout_.Start(FROM_HERE, kPatience,
                   base::BindOnce(&OneMethod::TimedOut, base::Unretained(this),
                                  method));
    return true;
  }

  void Dispatch(int id, const std::string& method, base::DictValue params) {
    base::DictValue message;
    message.Set("id", id);
    message.Set("method", method);
    message.Set("params", std::move(params));
    std::string json;
    // The message holds only what a JSON line parsed into, so a write failure
    // is a bug.
    CHECK(base::JSONWriter::Write(message, &json));
    host_->DispatchProtocolMessage(this, base::as_byte_span(json));
  }

  void TimedOut(const std::string& method) {
    Finish(base::unexpected(base::StrCat(
        {"the page did not answer ", method, " within ",
         base::NumberToString(kPatience.InSeconds()), " seconds"})));
  }

  void Finish(base::expected<base::DictValue, std::string> answer) {
    if (answered_.is_null()) {
      return;
    }
    timeout_.Stop();
    shown_.RunAndReset();
    std::move(answered_).Run(std::move(answer));
    // Not now: the host may be dispatching to this client.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&OneMethod::DetachAndDelete, base::Unretained(this)));
  }

  void DetachAndDelete() {
    if (attached_) {
      host_->DetachClient(this);
    }
    delete this;
  }

  const scoped_refptr<content::DevToolsAgentHost> host_;
  base::ScopedClosureRunner shown_;
  DevToolsAnswered answered_;
  bool attached_ = false;
  base::OneShotTimer timeout_;
  // Sends the method after the one sent first; see SendAfter.
  base::OnceCallback<void(const base::DictValue& result)> then_;
  base::CallbackListSubscription dialog_opened_;
};

// Answers Domicile.dialog: the dialog the shell shows for `guest`'s page,
// under `dialog`, or no `dialog` when it shows none.
base::DictValue DialogOf(const WebViewGuest& guest) {
  base::DictValue answer;
  const std::optional<GuestDialogs::Shown>& shown = guest.shown_dialog();
  if (shown.has_value()) {
    base::DictValue dialog;
    dialog.Set("type", WebViewDialogTypeName(shown->type));
    dialog.Set("message", shown->message);
    dialog.Set("defaultValue", shown->default_prompt);
    answer.Set("dialog", std::move(dialog));
  }
  return answer;
}

// Carries out Domicile.answerDialog on `guest`'s page with `params`.
base::expected<base::DictValue, std::string> AnswerDialog(
    WebViewGuest& guest,
    const base::DictValue& params) {
  const std::optional<bool> accept = params.FindBool("accept");
  const base::Value* text = params.Find("text");
  if (!accept.has_value() || (text != nullptr && !text->is_string())) {
    return base::unexpected(
        "Domicile.answerDialog takes \"accept\", true or false, and may take "
        "\"text\", a string");
  }
  return guest
      .AnswerDialogForAgent(*accept, text == nullptr
                                         ? std::u16string()
                                         : base::UTF8ToUTF16(text->GetString()))
      .transform([] { return base::DictValue(); });
}

// Answers Domicile.press from what kPressCovered answered.
void AnswerPress(DevToolsAnswered answered,
                 base::expected<base::DictValue, std::string> ran) {
  if (!ran.has_value()) {
    std::move(answered).Run(std::move(ran));
    return;
  }
  const std::optional<bool> pressed =
      ran->FindBoolByDottedPath("result.value");
  if (!pressed.has_value()) {
    const std::string* why =
        ran->FindStringByDottedPath("exceptionDetails.exception.description");
    std::move(answered).Run(base::unexpected(
        why != nullptr ? *why : std::string("the element could not be pressed")));
    return;
  }
  std::move(answered).Run(
      base::ok(base::DictValue().Set("pressed", *pressed)));
}

// Carries out Domicile.press on the shell's page with `params`. A window on a
// workspace nobody looks at is laid out behind the desk, where a click by
// position reaches whatever is drawn over it.
void PressInShell(content::WebContents& shell,
                  const base::DictValue& params,
                  DevToolsAnswered answered) {
  const std::optional<int> element = params.FindInt("backendNodeId");
  const std::optional<double> x = params.FindDouble("x");
  const std::optional<double> y = params.FindDouble("y");
  if (!element.has_value() || !x.has_value() || !y.has_value()) {
    std::move(answered).Run(base::unexpected(
        "Domicile.press takes \"backendNodeId\", \"x\" and \"y\", numbers"));
    return;
  }
  // Owns itself until answered.
  (new OneMethod(content::DevToolsAgentHost::GetOrCreateFor(&shell),
                 base::ScopedClosureRunner(),
                 base::BindOnce(&AnswerPress, std::move(answered))))
      ->SendAfter(
          "DOM.resolveNode",
          base::DictValue().Set("backendNodeId", *element),
          "Runtime.callFunctionOn",
          base::BindOnce(
              [](double x, double y, const base::DictValue& resolved) {
                const std::string* object =
                    resolved.FindStringByDottedPath("object.objectId");
                // DOM.resolveNode fails rather than answer no object.
                CHECK(object);
                return base::DictValue()
                    .Set("objectId", *object)
                    .Set("functionDeclaration", kPressCovered)
                    .Set("arguments",
                         base::ListValue()
                             .Append(base::DictValue().Set("value", x))
                             .Append(base::DictValue().Set("value", y)))
                    .Set("returnByValue", true);
              },
              *x, *y));
}

// Answers Domicile.fileChooser: the file request `guest`'s page holds for the
// agent, under `chooser`, or no `chooser` when none waits.
base::DictValue FileChooserOf(const WebViewGuest& guest) {
  base::DictValue answer;
  std::optional<WebViewGuest::AgentFileRequest> request =
      guest.agent_file_request();
  if (!request.has_value()) {
    return answer;
  }
  base::ListValue accept;
  for (const std::string& extension : request->accept) {
    accept.Append(extension);
  }
  base::DictValue chooser;
  chooser.Set("origin", request->origin);
  chooser.Set("mode", WebViewFileChooserModeName(request->mode));
  chooser.Set("accept", std::move(accept));
  chooser.Set("suggestedName", request->suggested_name);
  chooser.Set("folder", request->folder);
  answer.Set("chooser", std::move(chooser));
  return answer;
}

// Why `paths` can't answer a request in `mode`, if they can't: a file an open
// names that is not there, or a save into no folder. Blocking; run on the
// thread pool.
std::optional<std::string> MissingFrom(mojom::WebViewFileChooserMode mode,
                                       const std::vector<std::string>& paths) {
  const base::FilePath home = base::GetHomeDir();
  for (const std::string& said : paths) {
    std::optional<base::FilePath> path = ResolvedPath(home, said);
    if (!path.has_value()) {
      // AnswerAgentFileRequest refuses it, saying why.
      continue;
    }
    switch (mode) {
      case mojom::WebViewFileChooserMode::kOpen:
      case mojom::WebViewFileChooserMode::kOpenMultiple:
        if (!base::PathExists(*path) || base::DirectoryExists(*path)) {
          return base::StrCat({"there is no file ", path->value()});
        }
        break;
      case mojom::WebViewFileChooserMode::kOpenFolder:
      case mojom::WebViewFileChooserMode::kUploadFolder:
        if (!base::DirectoryExists(*path)) {
          return base::StrCat({"there is no folder ", path->value()});
        }
        break;
      case mojom::WebViewFileChooserMode::kSave:
        if (!base::DirectoryExists(path->DirName())) {
          return base::StrCat(
              {"there is no folder ", path->DirName().value(), " to save in"});
        }
        break;
    }
  }
  return std::nullopt;
}

// Carries out Domicile.chooseFiles on browser window `window`: answers its
// held file request with `params`' `files`, or cancels it with `cancel`.
void ChooseFiles(const std::string& window,
                 const base::DictValue& params,
                 DevToolsAnswered answered) {
  content::WebContents* page = BrowserWindowContents(window);
  WebViewGuest* guest =
      page == nullptr ? nullptr : WebViewGuest::FromWebContents(page);
  if (guest == nullptr) {
    std::move(answered).Run(base::unexpected(
        base::StrCat({"browser window ", window, " closed"})));
    return;
  }
  const base::ListValue* files = params.FindList("files");
  const bool cancel = params.FindBool("cancel").value_or(false);
  if ((files == nullptr) == !cancel) {
    std::move(answered).Run(base::unexpected(
        "Domicile.chooseFiles takes \"files\", a list of paths, or "
        "\"cancel\": true"));
    return;
  }
  if (cancel) {
    base::expected<void, std::string> done =
        guest->AnswerAgentFileRequest(std::nullopt);
    std::move(answered).Run(done.transform([] { return base::DictValue(); }));
    return;
  }
  std::vector<std::string> paths;
  for (const base::Value& file : *files) {
    if (!file.is_string()) {
      std::move(answered).Run(base::unexpected(
          "Domicile.chooseFiles's \"files\" are paths, as strings"));
      return;
    }
    paths.push_back(file.GetString());
  }
  std::optional<WebViewGuest::AgentFileRequest> request =
      guest->agent_file_request();
  if (!request.has_value()) {
    // AnswerAgentFileRequest says why.
    std::move(answered).Run(guest->AnswerAgentFileRequest(std::move(paths))
                                .transform([] { return base::DictValue(); }));
    return;
  }
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock()},
      base::BindOnce(&MissingFrom, request->mode, paths),
      base::BindOnce(
          [](const std::string& window, std::vector<std::string> paths,
             DevToolsAnswered answered, std::optional<std::string> missing) {
            if (missing.has_value()) {
              std::move(answered).Run(base::unexpected(*missing));
              return;
            }
            content::WebContents* page = BrowserWindowContents(window);
            WebViewGuest* guest = page == nullptr
                                      ? nullptr
                                      : WebViewGuest::FromWebContents(page);
            if (guest == nullptr) {
              std::move(answered).Run(base::unexpected(
                  base::StrCat({"browser window ", window, " closed"})));
              return;
            }
            std::move(answered).Run(
                guest->AnswerAgentFileRequest(std::move(paths)).transform([] {
                  return base::DictValue();
                }));
          },
          window, std::move(paths), std::move(answered)));
}

// Why `method` with `params` can't be sent to `page` for an agent kept on
// `site`, or nothing if it can: the page left the site, or is about to for the
// user, or the method would take it off.
std::optional<std::string> WhyOffSite(content::WebContents& page,
                                      const url::Origin& site,
                                      const std::string& method,
                                      const base::DictValue& params) {
  if (!IsOnAgentSite(site, page.GetLastCommittedURL())) {
    return base::StrCat(
        {"it left ", site.Serialize(), ", the site the user shared it on"});
  }
  content::NavigationController& history = page.GetController();
  if (const content::NavigationEntry* pending = history.GetPendingEntry();
      CanNavigate(method) && pending != nullptr &&
      !IsOnAgentSite(site, pending->GetURL())) {
    return base::StrCat({"it is leaving ", site.Serialize(),
                         ", the site the user shared it on"});
  }
  bool stays = true;
  if (method == "Page.navigate") {
    const std::string* url = params.FindString("url");
    stays = url != nullptr && IsOnAgentSite(site, GURL(*url));
  } else if (method == "Page.navigateToHistoryEntry") {
    const std::optional<int> id = params.FindInt("entryId");
    stays = false;
    for (int at = 0; at < history.GetEntryCount(); ++at) {
      const content::NavigationEntry& entry = *history.GetEntryAtIndex(at);
      stays = stays || (entry.GetUniqueID() == id &&
                        IsOnAgentSite(site, entry.GetURL()));
    }
  }
  if (stays) {
    return std::nullopt;
  }
  return base::StrCat({method, " would take it off ", site.Serialize(),
                       ", the site the user shared it on"});
}

// Keeps what an agent's method sets off in `guest`'s page on `site`, or lets it
// go anywhere for an agent that has none.
void HoldToSite(WebViewGuest& guest, const std::optional<url::Origin>& site) {
  if (site.has_value()) {
    guest.KeepAgentOn(*site);
  } else {
    guest.LetAgentLeave();
  }
}

// Whether `page` shows a local file, or a blank page one opened, whose script
// could read other files as pictures and styles.
bool ReadsLocalFiles(content::WebContents& page) {
  return page.GetLastCommittedURL().SchemeIsFile() ||
         page.GetPrimaryMainFrame()->GetLastCommittedOrigin().scheme() ==
             url::kFileScheme;
}

// SendDevToolsToBrowserWindow, past asking where private windows are drawn.
void SendDevToolsNow(const std::string& window,
                     const std::optional<std::string>& agent,
                     const std::optional<url::Origin>& site,
                     bool only_shared,
                     const std::string& method,
                     base::DictValue params,
                     DevToolsAnswered answered) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  content::WebContents* page = window == kShellWindow
                                   ? DeskShellContents()
                                   : BrowserWindowContents(window);
  if (page == nullptr) {
    std::move(answered).Run(base::unexpected(
        base::StrCat({"no browser window ", window, " is open"})));
    return;
  }
  if (window == kShellWindow && std::ranges::contains(kShellKeeps, method)) {
    std::move(answered).Run(base::unexpected(
        base::StrCat({method, " is refused on the shell's page"})));
    return;
  }
  // Before the private check: closing and focusing read nothing of the page,
  // and `domicile close-window` and `focus-window` act on the user's private
  // windows too.
  if (method == kCloseMethod || method == kFocusMethod) {
    if (window == kShellWindow) {
      std::move(answered).Run(base::unexpected(base::StrCat(
          {method, " is for a browser window; the shell's page stays"})));
      return;
    }
    if (method == kFocusMethod && agent.has_value()) {
      std::move(answered).Run(base::unexpected(
          base::StrCat({method,
                        " moves the user's keyboard; an agent's own goes to a "
                        "window with focus-window --agent"})));
      return;
    }
    if (method == kCloseMethod) {
      UserAskedToCloseBrowserWindow(window);
    } else {
      FocusBrowserWindow(window);
    }
    std::move(answered).Run(base::ok(base::DictValue()));
    return;
  }
  if (page->GetBrowserContext()->IsOffTheRecord()) {
    std::move(answered).Run(base::unexpected(base::StrCat(
        {"browser window ", window,
         " is private, and agents do not drive private windows"})));
    return;
  }
  if (ShowsDevTools(*page)) {
    std::move(answered).Run(base::unexpected(base::StrCat(
        {"browser window ", window,
         " is the user's DevTools, and agents do not drive DevTools"})));
    return;
  }
  if (site.has_value()) {
    if (const std::optional<std::string> why =
            WhyOffSite(*page, *site, method, params)) {
      std::move(answered).Run(base::unexpected(base::StrCat(
          {"browser window ", window, " can't be driven: ", *why})));
      return;
    }
  }
  // Domicile's own methods: a page's file request, held for the agent whose
  // input set it off. See WebViewGuest::AskForFiles.
  if (method == kFileChooserMethod || method == kChooseFilesMethod) {
    WebViewGuest* guest = window == kShellWindow
                              ? nullptr
                              : WebViewGuest::FromWebContents(page);
    if (guest == nullptr) {
      std::move(answered).Run(base::unexpected(base::StrCat(
          {method, " is for a browser window's page; the shell's own page "
                   "asks the desktop's file chooser portal"})));
      return;
    }
    if (method == kFileChooserMethod) {
      std::move(answered).Run(base::ok(FileChooserOf(*guest)));
      return;
    }
    ChooseFiles(window, params, std::move(answered));
    return;
  }
  if (method == kDialogMethod || method == kAnswerDialogMethod) {
    WebViewGuest* guest = window == kShellWindow
                              ? nullptr
                              : WebViewGuest::FromWebContents(page);
    if (guest == nullptr) {
      std::move(answered).Run(base::unexpected(base::StrCat(
          {method, " is for a browser window's page; the shell's own opens "
                   "no dialogs"})));
      return;
    }
    if (CanNavigate(method)) {
      HoldToSite(*guest, site);
    }
    std::move(answered).Run(method == kDialogMethod
                                ? base::ok(DialogOf(*guest))
                                : AnswerDialog(*guest, params));
    return;
  }
  if (method == kPressMethod) {
    if (window != kShellWindow) {
      std::move(answered).Run(base::unexpected(base::StrCat(
          {method, " is for the shell's page; a browser window's takes "
                   "Input.dispatchMouseEvent"})));
      return;
    }
    PressInShell(*page, params, std::move(answered));
    return;
  }
  // DevTools says a page loads only as events, and a client that sends one
  // method hears none of them.
  if (method == kLoadingMethod) {
    // A page paused at a dialog loads nothing more until it is answered.
    WebViewGuest* guest = WebViewGuest::FromWebContents(page);
    const bool paused = guest != nullptr && guest->shown_dialog().has_value();
    base::DictValue loading;
    loading.Set("loading", page->IsLoading() && !paused);
    std::move(answered).Run(base::ok(std::move(loading)));
    return;
  }
  // An Electron app's pages are local files, and going between them is how
  // the app works.
  WebViewGuest* kept = only_shared && window != kShellWindow
                           ? WebViewGuest::FromWebContents(page)
                           : nullptr;
  if (kept != nullptr && kept->is_app_page()) {
    kept = nullptr;
  }
  if (kept != nullptr && method == kEvaluate && ReadsLocalFiles(*page)) {
    std::move(answered).Run(base::unexpected(base::StrCat(
        {"browser window ", window,
         " shows a local file, where script could read other files: it takes "
         "the whole desktop"})));
    return;
  }
  WebViewGuest* guest =
      window == kShellWindow ? nullptr : WebViewGuest::FromWebContents(page);
  if (guest != nullptr && guest->shown_dialog().has_value()) {
    std::move(answered).Run(base::unexpected(kPausedAtDialog));
    return;
  }
  if (guest != nullptr && GivesUserActivation(method, params)) {
    // A file chooser this sets off is the agent's, and so are the copies and
    // pastes it makes. Upstream's DevTools has the first for its own clients:
    // Page.setInterceptFileChooserDialog.
    NoteAgentDrove(*guest, agent);
  }
  if (guest != nullptr && CanNavigate(method)) {
    HoldToSite(*guest, site);
  }
  // After NoteAgentDrove, which lets the page go.
  if (kept != nullptr && RunsPageHandlers(method)) {
    kept->KeepAgentToFile();
  }
  // A window on a workspace nobody is looking at is hidden, and a hidden page
  // runs no frames for what an act sets off. Agents drive windows nobody
  // watches, so the page runs as shown until it answers. The shell's page is
  // always shown.
  base::ScopedClosureRunner running =
      window == kShellWindow
          ? base::ScopedClosureRunner()
          : page->IncrementCapturerCount(
                /*capture_size=*/gfx::Size(), /*stay_hidden=*/false,
                /*stay_awake=*/false, /*is_activity=*/false);
  // A page its shell does not lay out, as on a workspace nobody is looking
  // at, presents no frame for Page.captureScreenshot to wait for. A picture
  // of it lists it as captured until it answers, as the desktop's own
  // screenshot of a window does, and the shell lays a captured window out
  // where nobody sees it.
  base::ScopedClosureRunner shown =
      window != kShellWindow && method == kCaptureScreenshot
          ? base::ScopedClosureRunner(base::BindOnce(
                [](base::ScopedClosureRunner running,
                   base::ScopedClosureRunner listed) {},
                std::move(running), CaptureBrowserWindow(window)))
          : std::move(running);
  // Owns itself until answered.
  OneMethod* client =
      new OneMethod(content::DevToolsAgentHost::GetOrCreateFor(page),
                    std::move(shown), std::move(answered));
  if (guest != nullptr) {
    // Input has no result to miss. A read or a script does.
    client->AnswerOnceDialogOpens(*guest, method.starts_with("Input."));
  }
  client->Send(method, std::move(params));
}

// Answers the shell's picture, `answer`, unless a private window is shown now.
void AnswerShellPicture(
    DevToolsAnswered answered,
    base::expected<base::DictValue, std::string> answer,
    base::expected<std::vector<gfx::Rect>, std::string> areas) {
  if (std::optional<std::string> refused = ShellShowsPrivate(areas)) {
    LOG(WARNING) << "domicile: " << *refused;
    std::move(answered).Run(base::unexpected(*std::move(refused)));
    return;
  }
  std::move(answered).Run(std::move(answer));
}

// Takes the shell's picture unless a private window is shown, asking again
// once it is taken, so one shown meanwhile is not pictured either.
void PictureShellUnlessPrivate(
    std::string window,
    std::optional<std::string> agent,
    std::optional<url::Origin> site,
    bool only_shared,
    std::string method,
    base::DictValue params,
    DevToolsAnswered answered,
    base::expected<std::vector<gfx::Rect>, std::string> areas) {
  if (std::optional<std::string> refused = ShellShowsPrivate(areas)) {
    LOG(WARNING) << "domicile: " << *refused;
    std::move(answered).Run(base::unexpected(*std::move(refused)));
    return;
  }
  SendDevToolsNow(
      window, agent, site, only_shared, method, std::move(params),
      base::BindOnce(
          [](DevToolsAnswered answered,
             base::expected<base::DictValue, std::string> answer) {
            FindShellPrivateAreas(base::BindOnce(
                &AnswerShellPicture, std::move(answered), std::move(answer)));
          },
          std::move(answered)));
}

}  // namespace

void SendDevToolsToBrowserWindow(const std::string& window,
                                 const std::optional<std::string>& agent,
                                 const std::optional<url::Origin>& site,
                                 bool only_shared,
                                 const std::string& method,
                                 base::DictValue params,
                                 DevToolsAnswered answered) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  if (window != kShellWindow || method != kCaptureScreenshot) {
    SendDevToolsNow(window, agent, site, only_shared, method, std::move(params),
                    std::move(answered));
    return;
  }
  // The shell's page draws a private window's tabs and address bar, and the
  // window's page with them, so its picture is refused while one is shown.
  FindShellPrivateAreas(base::BindOnce(&PictureShellUnlessPrivate, window,
                                       agent, site, only_shared, method,
                                       std::move(params), std::move(answered)));
}

std::optional<std::string> ShellShowsPrivate(
    const base::expected<std::vector<gfx::Rect>, std::string>& areas) {
  if (!areas.has_value()) {
    return base::StrCat(
        {"the shell's page is not pictured: where private "
         "windows are drawn is unknown: ",
         areas.error()});
  }
  if (!areas->empty()) {
    return "the shell's page is not pictured while it shows a private "
           "window; the desktop's screenshot blacks private windows out";
  }
  return std::nullopt;
}

}  // namespace domicile
