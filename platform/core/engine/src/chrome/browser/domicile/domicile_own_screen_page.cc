// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_own_screen_page.h"

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/check.h"
#include "base/command_line.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/logging.h"
#include "base/memory/raw_ref.h"
#include "base/memory/ref_counted_memory.h"
#include "base/notreached.h"
#include "base/supports_user_data.h"
#include "base/task/thread_pool.h"
#include "components/domicile/common/domicile_scheme.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_controller.h"
#include "content/public/browser/web_ui_data_source.h"
#include "content/public/browser/web_ui_message_handler.h"
#include "content/public/browser/webui_config.h"
#include "content/public/browser/webui_config_map.h"
#include "content/public/common/url_constants.h"
#include "ui/base/page_transition_types.h"
#include "url/gurl.h"

namespace domicile {
namespace {

constexpr char kHost[] = "domicile-own-screen";
constexpr char kIndex[] = "index.html";
constexpr char kTrial[] = "trial.html";

// What a page sends (`chrome.send`).
constexpr char kReady[] = "ready";
constexpr char kDrew[] = "drew";
constexpr char kAnswer[] = "answer";
constexpr char kTyped[] = "typed";
constexpr char kFolders[] = "folders";

// The function the page defines to hear of the user's folders.
constexpr char kHearFolders[] = "hearFolders";

// The listener of the contents the screen made. A page in any other has none.
class Listener : public base::SupportsUserData::Data {
 public:
  explicit Listener(OwnScreenPageListener& listener) : listener_(listener) {}

  static OwnScreenPageListener* Of(content::WebContents& contents) {
    Listener* data = static_cast<Listener*>(contents.GetUserData(&kKey));
    return data == nullptr ? nullptr : &*data->listener_;
  }

  static void Set(content::WebContents& contents,
                  OwnScreenPageListener& listener) {
    contents.SetUserData(&kKey, std::make_unique<Listener>(listener));
  }

 private:
  static constexpr int kKey = 0;

  const raw_ref<OwnScreenPageListener> listener_;
};

class Handler : public content::WebUIMessageHandler {
 public:
  // content::WebUIMessageHandler:
  void RegisterMessages() override {
    // Unretained: the WebUI owns this and its callbacks.
    web_ui()->RegisterMessageCallback(
        kReady,
        base::BindRepeating(&Handler::Ready, base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        kDrew, base::BindRepeating(&Handler::Drew, base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        kAnswer,
        base::BindRepeating(&Handler::Answer, base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        kFolders,
        base::BindRepeating(&Handler::Folders, base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        kTyped, base::BindRepeating(&Handler::Typed, base::Unretained(this)));
  }

 private:
  void Ready(const base::ListValue&) {
    if (OwnScreenPageListener* listener = Heard()) {
      listener->PageReady();
    }
  }

  void Drew(const base::ListValue& drew) {
    if (OwnScreenPageListener* listener = Heard()) {
      listener->PageDrew(drew);
    }
  }

  void Answer(const base::ListValue& answer) {
    if (OwnScreenPageListener* listener = Heard()) {
      listener->PageAnswered(answer);
    }
  }

  void Folders(const base::ListValue& args) {
    OwnScreenPageListener* listener = Heard();
    if (listener == nullptr) {
      return;
    }
    if (args.size() < 2 || !args[0].is_int() || !args[1].is_dict()) {
      LOG(ERROR) << "domicile: Domicile's own screen asked for folders in a way "
                    "that can't be read; dropped.";
      return;
    }
    listener->PageAskedFolders(args[0].GetInt(), args[1].GetDict().Clone());
  }

  void Typed(const base::ListValue&) {
    if (OwnScreenPageListener* listener = Heard()) {
      listener->PageTyped();
    }
  }

  OwnScreenPageListener* Heard() {
    return Listener::Of(*web_ui()->GetWebContents());
  }
};

std::string FileOf(const std::string& path) {
  // WebUIDataSource gives the path with no leading slash, and any query.
  const std::string file = path.substr(0, path.find('?'));
  return file.empty() ? kIndex : file;
}

scoped_refptr<base::RefCountedMemory> Read(const base::FilePath& file) {
  std::string bytes;
  if (!base::ReadFileToString(file, &bytes)) {
    PLOG(ERROR) << "domicile: cannot read " << file.value()
                << ", part of what Domicile draws above the shell";
    return nullptr;
  }
  return base::MakeRefCounted<base::RefCountedString>(std::move(bytes));
}

void Serve(const std::string& path,
           content::WebUIDataSource::GotDataCallback got) {
  const base::FilePath root =
      base::CommandLine::ForCurrentProcess()->GetSwitchValuePath(
          kDomicileOwnScreenRootSwitch);
  const base::FilePath file = base::FilePath::FromUTF8Unsafe(FileOf(path));
  if (root.empty() || file.IsAbsolute() || file.ReferencesParent()) {
    LOG(ERROR) << "domicile: Domicile's own pages have no " << file.value()
               << " under --" << kDomicileOwnScreenRootSwitch << "=\""
               << root.value() << "\"";
    std::move(got).Run(nullptr);
    return;
  }
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_BLOCKING},
      base::BindOnce(&Read, root.Append(file)), std::move(got));
}

class OwnScreenUI : public content::WebUIController {
 public:
  explicit OwnScreenUI(content::WebUI* web_ui)
      : content::WebUIController(web_ui) {
    content::WebUIDataSource* source = content::WebUIDataSource::CreateAndAdd(
        web_ui->GetWebContents()->GetBrowserContext(), kHost);
    // chrome://'s own policy stands: only the page's files run.
    source->SetRequestFilter(
        base::BindRepeating([](const std::string&) { return true; }),
        base::BindRepeating(&Serve));
    web_ui->AddMessageHandler(std::make_unique<Handler>());
  }

  OwnScreenUI(const OwnScreenUI&) = delete;
  OwnScreenUI& operator=(const OwnScreenUI&) = delete;

  ~OwnScreenUI() override = default;
};

}  // namespace

bool OwnScreenPageDelegate::HandleContextMenu(
    content::RenderFrameHost&,
    const content::ContextMenuParams&) {
  return true;
}

bool OwnScreenPageDelegate::ShouldSuppressDialogs(content::WebContents*) {
  return true;
}

bool OwnScreenPageDelegate::CanDragEnter(content::WebContents*,
                                         const content::DropData&,
                                         blink::DragOperationsMask) {
  return false;
}

void RegisterOwnScreenPage() {
  content::WebUIConfigMap::GetInstance().AddWebUIConfig(
      std::make_unique<content::DefaultWebUIConfig<OwnScreenUI>>(
          content::kChromeUIScheme, kHost));
}

GURL OwnScreenPageUrl(OwnPage page) {
  const std::string root =
      std::string(content::kChromeUIScheme) + "://" + kHost + "/";
  switch (page) {
    case OwnPage::kQuestion:
      return GURL(root);
    case OwnPage::kTrial:
      return GURL(root + kTrial);
  }
  NOTREACHED();
}

void LoadOwnScreenPage(content::WebContents& contents,
                       OwnPage page,
                       OwnScreenPageListener& listener) {
  Listener::Set(contents, listener);
  contents.GetController().LoadURLWithParams(
      content::NavigationController::LoadURLParams(OwnScreenPageUrl(page)));
}

void AskOwnScreenPage(content::WebContents& contents,
                      std::string_view ask,
                      const base::DictValue& asked) {
  content::WebUI* web_ui = contents.GetWebUI();
  CHECK(web_ui) << "one of Domicile's own pages asked before it was ready";
  web_ui->CallJavascriptFunctionUnsafe(ask, asked);
}

void TellOwnScreenPageFolders(content::WebContents& contents,
                              int id,
                              const base::DictValue& reply) {
  // Gone when the page crashed meanwhile.
  if (content::WebUI* web_ui = contents.GetWebUI()) {
    web_ui->CallJavascriptFunctionUnsafe(kHearFolders, base::Value(id), reply);
  }
}

}  // namespace domicile
