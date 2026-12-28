// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_trial_card.h"

#include <stdint.h>

#include <memory>
#include <optional>
#include <string>
#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/process/kill.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_own_screen.h"
#include "chrome/browser/domicile/domicile_own_screen_page.h"
#include "chrome/browser/domicile/domicile_root_watch.h"
#include "components/domicile/browser/desk_lock.h"
#include "components/domicile/browser/own_screen_input.h"
#include "components/domicile/browser/trial_card.h"
#include "components/domicile/common/command_replies.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_observer.h"
#include "third_party/skia/include/core/SkColor.h"
#include "ui/aura/client/focus_change_observer.h"
#include "ui/aura/client/focus_client.h"
#include "ui/aura/client/window_types.h"
#include "ui/aura/window.h"
#include "ui/aura/window_tracker.h"
#include "ui/compositor/layer_type.h"
#include "ui/events/event.h"
#include "ui/events/event_handler.h"
#include "ui/events/types/event_type.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

namespace domicile {
namespace {

// How long the page has to draw the card.
constexpr base::TimeDelta kPatience = base::Seconds(10);

// How often to look for the shell's next window once its last one closed, as
// when the monitor it was on is unplugged.
constexpr base::TimeDelta kNextWindow = base::Milliseconds(100);

// One card, from being asked for to being gone. Owned by `Card`, whose callback
// deletes it.
class Showing : public OwnScreenPageListener,
                public OwnScreenPageDelegate,
                public content::WebContentsObserver,
                public ui::EventHandler,
                public RootWatchOwner,
                public aura::client::FocusChangeObserver {
 public:
  // Shows `card` above `shell`'s page. `answered` runs at most once, from a
  // posted task.
  Showing(const TrialCard& card,
          content::WebContents& shell,
          TrialCardAnswered answered)
      : card_(card),
        answered_(std::move(answered)),
        contents_(content::WebContents::Create(
            content::WebContents::CreateParams(shell.GetBrowserContext()))) {
    contents_->SetDelegate(this);
    // The desk shows around the card's round corners.
    contents_->SetPageBaseBackgroundColor(SK_ColorTRANSPARENT);
    Observe(contents_.get());
    patience_.Start(FROM_HERE, kPatience,
                    base::BindOnce(&Showing::GiveUp, base::Unretained(this),
                                   "its page did not draw in time"));
    PutUp();
    LoadOwnScreenPage(*contents_, OwnPage::kTrial, *this);
  }

  Showing(const Showing&) = delete;
  Showing& operator=(const Showing&) = delete;

  ~Showing() override {
    Observe(nullptr);
    TakeDown();
    contents_->SetDelegate(nullptr);
  }

  // Shows `card` in place of the last one, with what the user is typing kept.
  void ShowInstead(const TrialCard& card, TrialCardAnswered answered) {
    const bool other =
        card.trying != card_.trying || card.back_to != card_.back_to;
    card_ = card;
    answered_ = std::move(answered);
    if (ready_) {
      PageReady();
    }
    // The buttons mean something else now.
    if (other && drew_) {
      input_.Drawn(base::TimeTicks::Now());
    }
  }

  // Whether its page is gone, so it shows nothing more.
  bool failed() const { return failed_; }

  bool Covers(const aura::Window& root, const gfx::Point& point) const {
    return window_ != nullptr && root_ == &root && window_->IsVisible() &&
           window_->bounds().Contains(point);
  }

  // Shows or hides it, for whether it has drawn and the desk is locked.
  void Update() {
    if (window_ == nullptr) {
      return;
    }
    if (drew_ && !DeskLock::IsLocked()) {
      window_->Show();
      input_.Drawn(base::TimeTicks::Now());
    } else {
      window_->Hide();
    }
  }

  // OwnScreenPageListener:
  void PageReady() override {
    ready_ = true;
    AskOwnScreenPage(*contents_, kAskAboutTrial, TrialCardForPage(card_));
  }
  void PageTyped() override { GiveKeyboardBackSoon(); }
  void PageDrew(const base::ListValue& drew) override {
    if (!TrialCardBounds(drew, gfx::Size())) {
      GiveUp("its page asked for no size: " + drew.DebugString());
      return;
    }
    patience_.Stop();
    const bool first = !drew_;
    drew_ = drew.Clone();
    Fit();
    if (first) {
      Update();
    }
  }
  void PageAnswered(const base::ListValue& answer) override {
    const std::optional<command_wire::ReplyTrialCard> pick =
        TrialCardAnswer(answer);
    if (!pick) {
      GiveUp("its page sent something that is no pick: " +
             answer.DebugString());
      return;
    }
    Finish(base::ok(*pick));
  }

  // content::WebContentsDelegate:
  void RendererUnresponsive(content::WebContents*,
                            content::RenderWidgetHost*,
                            base::RepeatingClosure) override {
    GiveUp("its page hung");
  }

  // content::WebContentsObserver:
  void PrimaryMainFrameRenderProcessGone(base::TerminationStatus) override {
    GiveUp("its page crashed");
  }

  // ui::EventHandler, on the card's window: every event in it comes here first.
  void OnEvent(ui::Event* event) override {
    if (!input_.Passes(*event, /*at_screen=*/true, base::TimeTicks::Now())) {
      event->SetHandled();
      event->StopPropagation();
    }
    // The desk focused the card before this heard of the press. A key can be
    // queued right behind it, ahead of a posted task.
    if (!card_.changes && (event->type() == ui::EventType::kMousePressed ||
                           event->type() == ui::EventType::kGestureBegin)) {
      GiveKeyboardBack();
    }
  }

  // aura::client::FocusChangeObserver:
  void OnWindowFocused(aura::Window* gained, aura::Window* lost) override {
    if (gained == nullptr || !window_->Contains(gained)) {
      return;
    }
    // A click on the card took the keyboard, which is the shell's.
    if (lost != nullptr && !window_->Contains(lost)) {
      had_keyboard_.Add(lost);
    }
    // A page that takes changes says when the user is done typing one.
    if (!card_.changes) {
      GiveKeyboardBackSoon();
    }
  }

  // RootWatchOwner:
  // Above everything but Domicile's own screen, which keeps itself on top: the
  // two would raise themselves over each other forever.
  void Raise() override {
    if (window_ == nullptr) {
      return;
    }
    aura::Window* top = nullptr;
    for (aura::Window* child : root_->children()) {
      if (child != OwnScreenWindow()) {
        top = child;
      }
    }
    if (top != window_.get()) {
      root_->StackChildAbove(window_.get(), top);
    }
  }
  void Fit() override {
    if (window_ == nullptr) {
      return;
    }
    const gfx::Size desk = root_->bounds().size();
    // Until the page says its size, it lays out in all the room there is.
    const gfx::Rect bounds =
        drew_ ? *TrialCardBounds(*drew_, desk) : gfx::Rect(TrialCardRoom(desk));
    window_->SetBounds(bounds);
    contents_->GetNativeView()->SetBounds(gfx::Rect(bounds.size()));
  }
  void RootClosing() override {
    TakeDown();
    AwaitWindow();
  }

 private:
  // Puts the card's window over the shell's, or waits for the shell to have
  // one. The window hides until the page has drawn.
  void PutUp() {
    content::WebContents* shell = DeskShellContents();
    aura::Window* root =
        shell == nullptr ? nullptr : shell->GetNativeView()->GetRootWindow();
    if (root == nullptr) {
      AwaitWindow();
      return;
    }
    root_ = root;
    // Not a menu or a tooltip, which the desk's other monitors mirror.
    window_ = std::make_unique<aura::Window>(nullptr,
                                             aura::client::WINDOW_TYPE_POPUP);
    window_->set_owned_by_parent(false);
    window_->Init(ui::LAYER_NOT_DRAWN);
    window_->SetName("DomicileTrialCard");
    window_->AddPreTargetHandler(this);
    window_->AddChild(contents_->GetNativeView());
    contents_->GetNativeView()->Show();

    root_watch_.Start(root_, window_.get());
    root_->AddChild(window_.get());
    aura::client::GetFocusClient(root_)->AddObserver(this);
    Fit();
    Raise();
    Update();
  }

  void AwaitWindow() {
    next_window_.Start(FROM_HERE, kNextWindow,
                       base::BindOnce(&Showing::PutUp, base::Unretained(this)));
  }

  // The reverse of `PutUp`. Does nothing if it is not up.
  void TakeDown() {
    if (window_ == nullptr) {
      return;
    }
    root_watch_.Stop();
    // Gone before a root window that closes.
    if (auto* focus = aura::client::GetFocusClient(root_)) {
      focus->RemoveObserver(this);
      GiveKeyboardBack();
    }
    window_->RemovePreTargetHandler(this);
    window_->RemoveChild(contents_->GetNativeView());
    window_.reset();
    root_ = nullptr;
  }

  // Posted because focus cannot move while it is moving.
  void GiveKeyboardBackSoon() {
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&Showing::GiveKeyboardBack, weak_factory_.GetWeakPtr()));
  }

  void GiveKeyboardBack() {
    if (window_ == nullptr || had_keyboard_.windows().empty()) {
      return;
    }
    aura::client::FocusClient* focus = aura::client::GetFocusClient(root_);
    aura::Window* back = had_keyboard_.Pop();
    if (window_->Contains(focus->GetFocusedWindow())) {
      focus->FocusWindow(back);
    }
  }

  void GiveUp(const std::string& why) {
    failed_ = true;
    LOG(ERROR) << "domicile: the card over " << card_.trying
               << " is gone: " << why;
    Finish(base::unexpected("the card is gone: " + why));
  }

  // Posted: this runs inside calls from what `answered_` deletes. Does nothing
  // after a pick, until the next card.
  void Finish(
      base::expected<command_wire::ReplyTrialCard, std::string> answer) {
    if (!answered_.is_null()) {
      patience_.Stop();
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(std::move(answered_), std::move(answer)));
    }
  }

  TrialCard card_;
  TrialCardAnswered answered_;
  // Whether the page takes a card.
  bool ready_ = false;
  bool failed_ = false;
  std::unique_ptr<content::WebContents> contents_;
  base::OneShotTimer patience_;
  base::OneShotTimer next_window_;
  OwnScreenInput input_;
  // The size the page drew at, once it has.
  std::optional<base::ListValue> drew_;

  // Set while the shell has a window.
  raw_ptr<aura::Window> root_ = nullptr;
  std::unique_ptr<aura::Window> window_;
  // The window that gets the keyboard back.
  aura::WindowTracker had_keyboard_;
  // Declared after the window, so it lets go of it first.
  RootWatch root_watch_{this};

  base::WeakPtrFactory<Showing> weak_factory_{this};
};

command_wire::ReplyTrialCard Hidden() {
  return {.picked = command_wire::TrialCardPick::kHidden};
}

// The card: at most one at a time.
class Card {
 public:
  Card() {
    DeskLock::OnChange(base::BindPostTask(
        content::GetUIThreadTaskRunner({}),
        // Unretained: this is a NoDestructor.
        base::BindRepeating(&Card::LockChanged, base::Unretained(this))));
  }

  void Show(const TrialCard& card, TrialCardAnswered answered) {
    if (card.revision < newest_) {
      std::move(answered).Run(base::ok(Hidden()));
      return;
    }
    newest_ = card.revision;
    if (!answered_.is_null()) {
      std::move(answered_).Run(base::ok(Hidden()));
    }
    content::WebContents* shell = DeskShellContents();
    if (shell == nullptr) {
      showing_.reset();
      std::move(answered).Run(
          base::unexpected("no shell is up to show a card over"));
      return;
    }
    answered_ = std::move(answered);
    TrialCardAnswered heard =
        base::BindOnce(&Card::Answered, base::Unretained(this), card.revision);
    if (showing_ != nullptr && !showing_->failed()) {
      showing_->ShowInstead(card, std::move(heard));
    } else {
      showing_ = std::make_unique<Showing>(card, *shell, std::move(heard));
    }
  }

  void Hide(uint32_t revision) {
    if (revision < newest_) {
      return;
    }
    newest_ = revision;
    showing_.reset();
    if (!answered_.is_null()) {
      std::move(answered_).Run(base::ok(Hidden()));
    }
  }

  bool Covers(const aura::Window& root, const gfx::Point& point) const {
    return showing_ != nullptr && showing_->Covers(root, point);
  }

 private:
  // A pick can be posted just before the card is taken down or replaced.
  void Answered(
      uint32_t revision,
      base::expected<command_wire::ReplyTrialCard, std::string> answer) {
    if (showing_ == nullptr || revision != newest_) {
      return;
    }
    if (!answer.has_value() || !TrialCardStays(answer->picked)) {
      showing_.reset();
    }
    std::move(answered_).Run(std::move(answer));
  }

  void LockChanged() {
    if (showing_ != nullptr) {
      showing_->Update();
    }
  }

  std::unique_ptr<Showing> showing_;
  // Null once the user picked something, until the next card.
  TrialCardAnswered answered_;
  // The newest revision shown or hidden.
  uint32_t newest_ = 0;
};

Card& TheCard() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  static base::NoDestructor<Card> card;
  return *card;
}

}  // namespace

void ShowTrialCard(const TrialCard& card, TrialCardAnswered answered) {
  TheCard().Show(card, std::move(answered));
}

void HideTrialCard(uint32_t revision) {
  TheCard().Hide(revision);
}

bool TrialCardCovers(const aura::Window& root, const gfx::Point& point) {
  return TheCard().Covers(root, point);
}

}  // namespace domicile
