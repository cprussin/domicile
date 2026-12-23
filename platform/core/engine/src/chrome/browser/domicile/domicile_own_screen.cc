// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_own_screen.h"

#include <stdint.h>

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/check.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/process/kill.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/values.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_own_screen_page.h"
#include "chrome/browser/domicile/domicile_root_watch.h"
#include "chrome/browser/domicile/domicile_shell_windows.h"
#include "components/domicile/browser/control_channel.h"
#include "components/domicile/browser/desk_lock.h"
#include "components/domicile/browser/own_screen_answer.h"
#include "components/domicile/browser/own_screen_folders.h"
#include "components/domicile/browser/own_screen_input.h"
#include "components/domicile/browser/own_screen_queue.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/common/host_lines.h"
#include "components/domicile/common/web_view_names.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/domicile_desk.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_delegate.h"
#include "content/public/browser/web_contents_observer.h"
#include "third_party/skia/include/core/SkColor.h"
#include "ui/aura/client/capture_client.h"
#include "ui/aura/client/drag_drop_client.h"
#include "ui/aura/client/focus_change_observer.h"
#include "ui/aura/client/focus_client.h"
#include "ui/aura/client/window_types.h"
#include "ui/aura/env.h"
#include "ui/aura/window.h"
#include "ui/aura/window_tracker.h"
#include "ui/aura/window_tree_host.h"
#include "ui/compositor/compositor.h"
#include "ui/compositor/layer.h"
#include "ui/compositor/layer_solid_color.h"
#include "ui/compositor/layer_type.h"
#include "ui/events/event.h"
#include "ui/events/event_handler.h"
#include "ui/events/event_target.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/transform.h"
#include "ui/ozone/public/ozone_platform.h"
#include "url/gurl.h"

namespace domicile {
namespace {

// How long the page has to draw a question, from when it is asked. A page that
// does not leaves the user nothing to answer, so the screen goes away.
constexpr base::TimeDelta kPatience = base::Seconds(10);

// Domicile's charcoal, which covers the shell even before the page draws.
constexpr SkColor4f kBackdrop = {0.09f, 0.09f, 0.1f, 1.0f};

// The desk as a picture in the screen: smaller, gray and dim, so the question
// is plainly in front of the desk and not on it.
constexpr float kDeskScale = 0.85f;
constexpr float kDeskTop = 0.12f;
constexpr float kDeskOpacity = 0.35f;

// One question, from being asked to being answered. Owned by `OwnScreen`, whose
// callback deletes it.
class Asking : public OwnScreenPageListener,
               public content::WebContentsDelegate,
               public content::WebContentsObserver,
               public ui::EventHandler,
               public RootWatchOwner,
               public aura::client::FocusChangeObserver {
 public:
  using Done = base::OnceCallback<void(base::DictValue)>;

  // Asks `question` above `shell`'s page. `done` runs once with the line that
  // answers it, from a posted task.
  Asking(OwnScreenQuestion question, content::WebContents& shell, Done done)
      : question_(std::move(question)),
        shell_(shell.GetWeakPtr()),
        done_(std::move(done)),
        contents_(content::WebContents::Create(
            content::WebContents::CreateParams(shell.GetBrowserContext()))) {
    contents_->SetDelegate(this);
    // The desk shows through; see `PutUp`.
    contents_->SetPageBaseBackgroundColor(SK_ColorTRANSPARENT);
    Observe(contents_.get());
    Wait();
    LoadOwnScreenPage(*contents_, *this);
  }

  Asking(const Asking&) = delete;
  Asking& operator=(const Asking&) = delete;

  ~Asking() override {
    Observe(nullptr);
    TakeDown();
    contents_->SetDelegate(nullptr);
  }

  bool IsAsking(std::string_view ask, uint32_t id) const {
    return question_.ask == ask && question_.id == id;
  }

  // Null until the page has drawn the question.
  aura::Window* window() const { return window_.get(); }

  // Has the page show `page` in place of what it was asked.
  void Revise(base::DictValue page) {
    question_.page = std::move(page);
    if (ready_) {
      AskOwnScreenPage(*contents_, question_.ask, question_.page);
    }
  }

  // OwnScreenPageListener:
  void PageReady() override {
    ready_ = true;
    AskOwnScreenPage(*contents_, question_.ask, question_.page);
  }
  void PageDrewQuestion() override {
    if (window_ == nullptr) {
      PutUp();
    }
  }
  void PageAnswered(const base::ListValue& answer) override {
    std::optional<base::DictValue> answered = question_.read.Run(answer);
    if (!answered) {
      // Never what it sent, which may be a password.
      GiveUp("its page sent something that is no answer");
      return;
    }
    Finish(*std::move(answered));
  }
  void PageAskedFolders(int id, base::DictValue ask) override {
    if (!question_.picks_files) {
      GiveUp("its page looked through folders the question is not about");
      return;
    }
    base::ThreadPool::PostTaskAndReplyWithResult(
        FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_BLOCKING},
        base::BindOnce(&AnswerFolders, std::move(ask)),
        base::BindOnce(&Asking::TellFolders, weak_factory_.GetWeakPtr(), id));
  }

  // content::WebContentsDelegate:
  bool HandleContextMenu(content::RenderFrameHost&,
                         const content::ContextMenuParams&) override {
    return true;
  }
  bool ShouldSuppressDialogs(content::WebContents*) override { return true; }
  bool CanDragEnter(content::WebContents*,
                    const content::DropData&,
                    blink::DragOperationsMask) override {
    return false;
  }
  void RendererUnresponsive(content::WebContents*,
                            content::RenderWidgetHost*,
                            base::RepeatingClosure) override {
    GiveUp("its page hung");
  }

  // content::WebContentsObserver:
  void DidFirstVisuallyNonEmptyPaint() override {
    painted_ = true;
    TakePresses();
  }
  void PrimaryMainFrameRenderProcessGone(base::TerminationStatus) override {
    GiveUp("its page crashed");
  }

  // ui::EventHandler, on aura::Env: every event of every window comes here
  // first.
  void OnEvent(ui::Event* event) override {
    auto* target = static_cast<aura::Window*>(event->target());
    const bool at_screen = target != nullptr && window_->Contains(target);
    if (!input_.Passes(*event, at_screen, base::TimeTicks::Now())) {
      event->SetHandled();
      event->StopPropagation();
    }
  }

  // aura::client::FocusChangeObserver:
  void OnWindowFocused(aura::Window* gained, aura::Window*) override {
    // Nothing has the keyboard while a nested desk's window is not the host
    // session's active one, or this console is not the one shown.
    if (gained == nullptr || window_->Contains(gained)) {
      return;
    }
    // A page asked for the keyboard. Its keys are dropped until this has it
    // back, which waits because focus cannot move while it is moving.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&Asking::TakeKeyboard, weak_factory_.GetWeakPtr()));
  }

  // RootWatchOwner:
  void Raise() override {
    if (window_ != nullptr && root_->children().back() != window_.get()) {
      root_->StackChildAtTop(window_.get());
    }
  }
  void Fit() override {
    const gfx::Rect all(root_->bounds().size());
    window_->SetBounds(all);
    contents_->GetNativeView()->SetBounds(all);
    if (desk_ != nullptr) {
      desk_->layer()->SetBounds(
          shell_ == nullptr ? all
                            : shell_->GetNativeView()->GetBoundsInRootWindow());
      gfx::Transform smaller;
      smaller.Translate(all.width() * (1 - kDeskScale) / 2,
                        all.height() * kDeskTop);
      smaller.Scale(kDeskScale);
      desk_->layer()->SetTransform(smaller);
    }
  }
  void RootClosing() override {
    GiveUp("the window it was in closed");
    TakeDown();
  }

 private:
  // Covers the desk with the screen. The page has the question by now, so the
  // user never sees an empty one.
  void PutUp() {
    if (shell_ == nullptr ||
        shell_->GetNativeView()->GetRootWindow() == nullptr) {
      GiveUp("the shell's window closed");
      return;
    }
    root_ = shell_->GetNativeView()->GetRootWindow();

    // A drag, a held button or a confined pointer would keep the pointer with
    // the shell's page.
    if (auto* drags = aura::client::GetDragDropClient(root_);
        drags != nullptr && drags->IsDragDropInProgress()) {
      drags->DragCancel();
    }
    if (aura::Window* captor = aura::client::GetCaptureWindow(root_)) {
      captor->ReleaseCapture();
    }
    ui::OzonePlatform::GetInstance()->SetDomicilePointerConfinement(
        root_->GetHost()->GetAcceleratedWidget(), {});

    window_ = std::make_unique<aura::Window>(nullptr,
                                             aura::client::WINDOW_TYPE_POPUP);
    window_->set_owned_by_parent(false);
    window_->Init(ui::LAYER_SOLID_COLOR);
    window_->SetName("DomicileOwnScreen");
    window_->layer()->AsSolidColor()->SetColor(kBackdrop);
    // Says only that it hides nothing: behind an opaque window every page is
    // occluded, and Chromium cancels the file picker of a page that is.
    window_->SetTransparent(true);
    window_->layer()->SetMasksToBounds(true);
    desk_ = content::MirrorDomicileDeskPage(shell_.get());
    if (desk_ != nullptr) {
      desk_->layer()->SetOpacity(kDeskOpacity);
      desk_->layer()->SetLayerGrayscale(1.0f);
      window_->layer()->Add(desk_->layer());
    }
    window_->AddChild(contents_->GetNativeView());
    contents_->GetNativeView()->Show();

    root_watch_.Start(root_, window_.get());
    root_->AddChild(window_.get());
    Fit();
    window_->Show();

    aura::Env::GetInstance()->AddPreTargetHandler(
        this, ui::EventTarget::Priority::kSystem);
    aura::client::FocusClient* focus = aura::client::GetFocusClient(root_);
    if (aura::Window* focused = focus->GetFocusedWindow()) {
      had_keyboard_.Add(focused);
    }
    focus->AddObserver(this);
    TakeKeyboard();
    OwnScreenChanged();
    if (painted_) {
      TakePresses();
    }
    VLOG(1) << "domicile: asking question " << question_.id << " about "
            << question_.about;
  }

  // The reverse of `PutUp`. Does nothing if it never ran.
  void TakeDown() {
    if (window_ == nullptr) {
      return;
    }
    aura::Env::GetInstance()->RemovePreTargetHandler(this);
    root_watch_.Stop();
    // Gone before a root window that closes.
    if (auto* focus = aura::client::GetFocusClient(root_)) {
      focus->RemoveObserver(this);
      if (!had_keyboard_.windows().empty()) {
        focus->FocusWindow(had_keyboard_.Pop());
      }
    }
    window_->RemoveChild(contents_->GetNativeView());
    desk_.reset();
    window_.reset();
    root_ = nullptr;
    OwnScreenChanged();
  }

  void TakeKeyboard() {
    if (window_ != nullptr) {
      contents_->Focus();
    }
  }

  // The user sees the question from now.
  void TakePresses() {
    if (window_ != nullptr) {
      patience_.Stop();
      input_.Drawn(base::TimeTicks::Now());
    }
  }

  void Wait() {
    patience_.Start(
        FROM_HERE, kPatience,
        base::BindOnce(&Asking::OutOfPatience, base::Unretained(this)));
  }

  // Nothing draws while every display is off: the user finds the question when
  // they come back.
  void OutOfPatience() {
    aura::Window* root =
        shell_ == nullptr ? nullptr : shell_->GetNativeView()->GetRootWindow();
    if (root != nullptr && !root->GetHost()->compositor()->IsVisible()) {
      Wait();
      return;
    }
    GiveUp("its page did not draw in time");
  }

  void TellFolders(int id, base::DictValue reply) {
    TellOwnScreenPageFolders(*contents_, id, reply);
  }

  void GiveUp(const std::string& why) {
    LOG(ERROR) << "domicile: question " << question_.id << " about "
               << question_.about << " went unanswered: " << why;
    Finish(question_.unanswered.Clone());
  }

  // Posted: this runs inside calls from what `done_` deletes.
  void Finish(base::DictValue answer) {
    if (!done_.is_null()) {
      patience_.Stop();
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(std::move(done_), std::move(answer)));
    }
  }

  OwnScreenQuestion question_;
  const base::WeakPtr<content::WebContents> shell_;
  Done done_;
  std::unique_ptr<content::WebContents> contents_;
  base::OneShotTimer patience_;
  OwnScreenInput input_;
  bool painted_ = false;
  // Whether the page takes questions.
  bool ready_ = false;

  // Set while the screen is up.
  raw_ptr<aura::Window> root_ = nullptr;
  std::unique_ptr<aura::Window> window_;
  // Declared after the window so it is destroyed first: its layer is in the
  // window's.
  std::unique_ptr<content::DomicileDeskMirror> desk_;
  // The window that gets the keyboard back.
  aura::WindowTracker had_keyboard_;
  // Declared after the window, so it lets go of it first.
  RootWatch root_watch_{this};

  base::WeakPtrFactory<Asking> weak_factory_{this};
};

using SiteFilesPicked =
    base::OnceCallback<void(const std::optional<std::vector<std::string>>&)>;
using SitePromptAnswered =
    base::OnceCallback<void(bool accepted, int choice, std::string text)>;

// The screen: at most one question at a time.
class OwnScreen {
 public:
  void Ask(OwnScreenQuestion question, ShellAnswerTell tell) {
    // The one already up when another page's channel brings it, or the same one
    // after a reconnect. The channel that asked first may be gone.
    queue_.AskForCompositor(std::move(question), std::move(tell));
    Show();
  }

  void TakeBack(std::string_view ask) {
    queue_.TakeBack(ask);
    Show();
  }

  uint32_t AskForSite(const std::string& origin,
                      base::ListValue permissions,
                      SiteAnswered answered) {
    const uint32_t id = next_site_++;
    queue_.AskForSite(ForSite(id, origin, std::move(permissions)),
                      base::BindOnce(
                          [](SiteAnswered answered, base::DictValue line) {
                            std::move(answered).Run(SiteAllowed(line));
                          },
                          std::move(answered)));
    Show();
    return id;
  }

  uint32_t AskForSiteFiles(const std::string& origin,
                           base::DictValue files,
                           SiteFilesPicked picked) {
    const uint32_t id = next_site_++;
    queue_.AskForSite(ForSiteFiles(id, origin, std::move(files)),
                      base::BindOnce(
                          [](SiteFilesPicked picked, base::DictValue line) {
                            std::move(picked).Run(SiteFiles(line));
                          },
                          std::move(picked)));
    Show();
    return id;
  }

  // `what` and `asked` as in `ForSitePrompt`.
  uint32_t AskForSitePrompt(const std::string& origin,
                            std::string_view what,
                            base::DictValue asked,
                            SitePromptAnswered answered) {
    const uint32_t id = next_site_++;
    queue_.AskForSite(
        ForSitePrompt(id, origin, what, std::move(asked)),
        base::BindOnce(
            [](SitePromptAnswered answered, base::DictValue line) {
              std::optional<SitePromptAccepted> accepted =
                  SitePromptAnswer(line);
              if (accepted) {
                std::move(answered).Run(true, accepted->choice,
                                        std::move(accepted->text));
              } else {
                std::move(answered).Run(false, 0, std::string());
              }
            },
            std::move(answered)));
    Show();
    return id;
  }

  uint32_t AskForSiteSignIn(
      const std::string& origin,
      bool proxy,
      bool secure,
      base::OnceCallback<void(std::optional<SiteCredentials>)> answered) {
    const uint32_t id = next_site_++;
    queue_.AskForSite(
        ForSiteSignIn(id, origin, proxy, secure),
        base::BindOnce(
            [](base::OnceCallback<void(std::optional<SiteCredentials>)>
                   answered,
               base::DictValue line) {
              std::move(answered).Run(SiteSignInAnswer(line));
            },
            std::move(answered)));
    Show();
    return id;
  }

  uint32_t AskForSiteIdentity(
      const std::string& origin,
      base::DictValue step,
      base::OnceCallback<void(mojom::WebViewIdentityAction, int32_t)>
          answered) {
    const uint32_t id = next_site_++;
    queue_.AskForSite(
        ForSiteIdentity(id, origin, std::move(step)),
        base::BindOnce(
            [](base::OnceCallback<void(mojom::WebViewIdentityAction, int32_t)>
                   answered,
               base::DictValue line) {
              const SiteIdentityAnswered given = SiteIdentityAnswer(line);
              std::move(answered).Run(given.action, given.index);
            },
            std::move(answered)));
    Show();
    return id;
  }

  // Changes what the question `id` asks to `asked`.
  void ReviseSitePrompt(uint32_t id,
                        const std::string& origin,
                        std::string_view what,
                        base::DictValue asked) {
    base::DictValue page =
        ForSitePrompt(id, origin, what, std::move(asked)).page;
    if (asking_ != nullptr && asking_->IsAsking(kAskForSite, id)) {
      asking_->Revise(page.Clone());
    }
    queue_.ReviseForSite(id, std::move(page));
  }

  void StopAskingForSite(uint32_t id) {
    queue_.StopAskingForSite(id);
    Show();
  }

  void SetLocked(bool locked) {
    queue_.SetLocked(locked);
    Show();
  }

  aura::Window* window() const {
    return asking_ == nullptr ? nullptr : asking_->window();
  }

 private:
  // Puts up the next question, if another is up or none is.
  void Show() {
    const OwnScreenQuestion* next = queue_.Next();
    if (next == nullptr) {
      asking_.reset();
      return;
    }
    if (asking_ != nullptr && asking_->IsAsking(next->ask, next->id)) {
      return;
    }
    asking_.reset();
    content::WebContents* shell = DeskShellContents();
    if (shell == nullptr) {
      LOG(ERROR) << "domicile: question " << next->id << " about "
                 << next->about
                 << " went unanswered: no shell is up to ask it above";
      Answered(next->ask, next->id, next->unanswered.Clone());
      return;
    }
    // Unretained: this is a NoDestructor. A question taken back has no answer:
    // its `Asking` may be gone when this runs, and another may be up.
    asking_ = std::make_unique<Asking>(
        next->Clone(), *shell,
        base::BindOnce(&OwnScreen::Answered, base::Unretained(this), next->ask,
                       next->id));
  }

  void Answered(std::string_view ask, uint32_t id, base::DictValue answer) {
    OwnScreenQueue::Tell tell = queue_.Answered(ask, id);
    Show();
    if (tell) {
      std::move(tell).Run(std::move(answer));
    }
  }

  OwnScreenQueue queue_{DeskLock::IsLocked()};
  std::unique_ptr<Asking> asking_;
  uint32_t next_site_ = 1;
};

OwnScreen& Screen() {
  static base::NoDestructor<OwnScreen> screen;
  return *screen;
}

base::ScopedClosureRunner AskWhichFiles(const GURL& origin,
                                        mojom::WebViewFileChooserMode mode,
                                        const std::vector<std::string>& accept,
                                        const std::string& suggested_name,
                                        const std::string& folder,
                                        SiteFilesPicked picked) {
  base::ListValue extensions;
  for (const std::string& extension : accept) {
    extensions.Append(extension);
  }
  const uint32_t id = Screen().AskForSiteFiles(
      origin.spec(),
      base::DictValue()
          .Set("mode", WebViewFileChooserModeName(mode))
          .Set("accept", std::move(extensions))
          .Set("suggestedName", suggested_name)
          .Set("folder", folder)
          .Set("home", base::GetHomeDir().AsUTF8Unsafe()),
      std::move(picked));
  return base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id));
}

base::ScopedClosureRunner AskPromptOfUser(const mojom::WebViewPrompt& prompt,
                                          SitePromptAnswered answered) {
  base::ListValue details;
  for (const std::string& detail : prompt.details) {
    details.Append(detail);
  }
  const uint32_t id = Screen().AskForSitePrompt(
      prompt.origin.spec(), kSitePrompt,
      base::DictValue()
          .Set("kind", WebViewPromptKindName(prompt.kind))
          .Set("subject", prompt.subject)
          .Set("details", std::move(details))
          .Set("pin", prompt.pin),
      std::move(answered));
  return base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id));
}

OwnScreenDeviceRequest AskWhichDevice(
    const GURL& origin,
    const std::string& title,
    base::OnceCallback<void(const std::optional<std::vector<int32_t>>&)>
        answered) {
  const uint32_t id = Screen().AskForSitePrompt(
      origin.spec(), kSiteDevice, base::DictValue().Set("title", title),
      base::BindOnce(
          [](base::OnceCallback<void(
                 const std::optional<std::vector<int32_t>>&)> answered,
             bool accepted, int device, std::string) {
            std::move(answered).Run(
                accepted ? std::make_optional(std::vector<int32_t>{device})
                         : std::nullopt);
          },
          std::move(answered)));
  return {
      .offer = base::BindRepeating(
          [](uint32_t id, const std::string& origin, const std::string& title,
             const std::vector<mojom::WebViewDevicePtr>& devices) {
            base::ListValue offered;
            for (const mojom::WebViewDevicePtr& device : devices) {
              offered.Append(base::DictValue()
                                 .Set("id", device->id)
                                 .Set("name", device->name));
            }
            Screen().ReviseSitePrompt(id, origin, kSiteDevice,
                                      base::DictValue()
                                          .Set("title", title)
                                          .Set("devices", std::move(offered)));
          },
          id, origin.spec(), title),
      .asking =
          base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id))};
}

base::ScopedClosureRunner AskToOpenLink(
    const GURL& url,
    const GURL& origin,
    bool may_remember,
    base::OnceCallback<void(bool open, bool remember)> answered) {
  const uint32_t id = Screen().AskForSitePrompt(
      origin.spec(), kSiteLink,
      base::DictValue().Set("url", url.spec()).Set("mayRemember", may_remember),
      base::BindOnce(
          [](bool may_remember,
             base::OnceCallback<void(bool open, bool remember)> answered,
             bool accepted, int remember, std::string) {
            std::move(answered).Run(accepted,
                                    accepted && may_remember && remember == 1);
          },
          may_remember, std::move(answered)));
  return base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id));
}

base::ScopedClosureRunner AskForCredentials(
    const GURL& url,
    bool proxy,
    bool secure,
    base::OnceCallback<void(bool sign_in,
                            const std::string& username,
                            const std::string& password)> answered) {
  const uint32_t id = Screen().AskForSiteSignIn(
      url.spec(), proxy, secure,
      base::BindOnce(
          [](base::OnceCallback<void(bool sign_in, const std::string& username,
                                     const std::string& password)> answered,
             std::optional<SiteCredentials> credentials) {
            const bool sign_in = credentials.has_value();
            const SiteCredentials typed =
                std::move(credentials).value_or(SiteCredentials());
            std::move(answered).Run(sign_in, typed.username, typed.password);
          },
          std::move(answered)));
  return base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id));
}

base::ScopedClosureRunner AskHowToSignIn(
    const GURL& origin,
    const mojom::WebViewIdentityRequest& request,
    base::OnceCallback<void(mojom::WebViewIdentityAction, int32_t)> answered) {
  base::ListValue providers;
  for (const mojom::WebViewIdentityProviderPtr& provider : request.providers) {
    providers.Append(base::DictValue()
                         .Set("name", provider->name)
                         .Set("addAccount", provider->add_account));
  }
  base::ListValue accounts;
  for (const mojom::WebViewIdentityAccountPtr& account : request.accounts) {
    base::ListValue shared;
    for (const mojom::WebViewIdentityField field : account->shared) {
      shared.Append(WebViewIdentityFieldName(field));
    }
    accounts.Append(base::DictValue()
                        .Set("provider", account->provider)
                        .Set("name", account->name)
                        .Set("identifier", account->identifier)
                        .Set("picture", account->picture)
                        .Set("shared", std::move(shared)));
  }
  const uint32_t id = Screen().AskForSiteIdentity(
      origin.spec(),
      base::DictValue()
          .Set("step", WebViewIdentityStepName(request.step))
          .Set("site", request.site)
          .Set("frameSite", request.frame_site)
          .Set("purpose", WebViewIdentityPurposeName(request.purpose))
          .Set("providers", std::move(providers))
          .Set("accounts", std::move(accounts))
          .Set("hasDetails", !request.error_url.is_empty()),
      std::move(answered));
  return base::ScopedClosureRunner(base::BindOnce(&StopAskingForSite, id));
}

}  // namespace

void StartOwnScreen() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  RegisterOwnScreenPage();
  WebViewGuest::SetAskOwnScreenForFiles(base::BindRepeating(&AskWhichFiles));
  WebViewGuest::SetAskOwnScreenPrompt(base::BindRepeating(&AskPromptOfUser));
  WebViewGuest::SetAskOwnScreenForDevice(base::BindRepeating(&AskWhichDevice));
  WebViewGuest::SetAskOwnScreenToOpenLink(base::BindRepeating(&AskToOpenLink));
  WebViewGuest::SetAskOwnScreenToSignIn(
      base::BindRepeating(&AskForCredentials));
  WebViewGuest::SetAskOwnScreenForIdentity(
      base::BindRepeating(&AskHowToSignIn));
  SetShellQuestionSink(base::BindPostTask(
      content::GetUIThreadTaskRunner({}),
      base::BindRepeating([](std::optional<wire::ShellQuestion> question,
                             ShellAnswerTell tell) {
        if (question) {
          Screen().Ask(AboutShell(*std::move(question)), std::move(tell));
        } else {
          Screen().TakeBack(kAskAboutShell);
        }
      })));
  SetAppRequestSink(base::BindPostTask(
      content::GetUIThreadTaskRunner({}),
      base::BindRepeating([](std::optional<base::DictValue> line,
                             ShellAnswerTell tell) {
        if (!line) {
          Screen().TakeBack(kAskForApp);
          return;
        }
        std::optional<OwnScreenQuestion> question = ForApp(*std::move(line));
        if (!question) {
          LOG(ERROR) << "domicile: the compositor sent `ask_for_app` with a "
                        "request that has no id; dropped.";
          return;
        }
        Screen().Ask(*std::move(question), std::move(tell));
      })));
  SetDeskLockSink(base::BindPostTask(
      content::GetUIThreadTaskRunner({}),
      base::BindRepeating([](bool locked) { Screen().SetLocked(locked); })));
}

uint32_t AskForSite(const std::string& origin,
                    base::ListValue permissions,
                    SiteAnswered answered) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  return Screen().AskForSite(origin, std::move(permissions),
                             std::move(answered));
}

void StopAskingForSite(uint32_t id) {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  Screen().StopAskingForSite(id);
}

aura::Window* OwnScreenWindow() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  return Screen().window();
}

}  // namespace domicile
