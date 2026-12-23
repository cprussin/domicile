// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_trial_card.h"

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
#include "base/scoped_multi_source_observation.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_own_screen.h"
#include "chrome/browser/domicile/domicile_own_screen_page.h"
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
#include "ui/aura/window_observer.h"
#include "ui/aura/window_tracker.h"
#include "ui/compositor/layer_type.h"
#include "ui/events/event.h"
#include "ui/events/event_handler.h"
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
                public aura::WindowObserver,
                public aura::client::FocusChangeObserver {
 public:
  // Shows `card` above `shell`'s page. `gone` runs at most once, from a posted
  // task.
  Showing(TrialCard card, content::WebContents& shell, TrialCardGone gone)
      : card_(std::move(card)),
        gone_(std::move(gone)),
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
    AskOwnScreenPage(*contents_, kAskAboutTrial,
                     base::DictValue()
                         .Set("trying", card_.trying)
                         .Set("backTo", card_.back_to));
  }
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
    const std::optional<command_wire::TrialCardClosed> pick =
        TrialCardPick(answer);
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
  }

  // aura::client::FocusChangeObserver:
  void OnWindowFocused(aura::Window* gained, aura::Window* lost) override {
    if (gained == nullptr || !window_->Contains(gained)) {
      return;
    }
    // A click on the card took the keyboard, which is the shell's. It waits
    // because focus cannot move while it is moving.
    if (lost != nullptr && !window_->Contains(lost)) {
      had_keyboard_.Add(lost);
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&Showing::GiveKeyboardBack, weak_factory_.GetWeakPtr()));
  }

  // aura::WindowObserver, on the host's root window and its other children:
  void OnWindowAdded(aura::Window* window) override {
    if (window != window_.get()) {
      others_.AddObservation(window);
      Raise();
    }
  }
  void OnWillRemoveWindow(aura::Window* window) override {
    if (others_.IsObservingSource(window)) {
      others_.RemoveObservation(window);
    }
  }
  void OnWindowStackingChanged(aura::Window*) override { Raise(); }
  void OnWindowBoundsChanged(aura::Window* window,
                             const gfx::Rect&,
                             const gfx::Rect&,
                             ui::PropertyChangeReason) override {
    if (window == root_) {
      Fit();
    }
  }
  void OnWindowDestroying(aura::Window* window) override {
    if (window == root_) {
      TakeDown();
      AwaitWindow();
    }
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

    for (aura::Window* other : root_->children()) {
      others_.AddObservation(other);
    }
    others_.AddObservation(root_);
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
    others_.RemoveAllObservations();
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

  void Fit() {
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

  // Above everything but Domicile's own screen, which keeps itself on top: the
  // two would raise themselves over each other forever.
  void Raise() {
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

  // Posted: this runs inside calls from what `gone_` deletes.
  void Finish(
      base::expected<command_wire::TrialCardClosed, std::string> closed) {
    if (!gone_.is_null()) {
      patience_.Stop();
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(std::move(gone_), std::move(closed)));
    }
  }

  const TrialCard card_;
  TrialCardGone gone_;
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
  base::ScopedMultiSourceObservation<aura::Window, aura::WindowObserver>
      others_{this};

  base::WeakPtrFactory<Showing> weak_factory_{this};
};

// The card: at most one at a time.
class Card {
 public:
  Card() {
    DeskLock::OnChange(base::BindPostTask(
        content::GetUIThreadTaskRunner({}),
        // Unretained: this is a NoDestructor.
        base::BindRepeating(&Card::LockChanged, base::Unretained(this))));
  }

  void Show(const TrialCard& card, TrialCardGone gone) {
    Hide();
    content::WebContents* shell = DeskShellContents();
    if (shell == nullptr) {
      std::move(gone).Run(
          base::unexpected("no shell is up to show a card over"));
      return;
    }
    gone_ = std::move(gone);
    const int id = ++shown_;
    showing_ = std::make_unique<Showing>(
        card, *shell, base::BindOnce(&Card::Gone, base::Unretained(this), id));
  }

  void Hide() {
    if (showing_ != nullptr) {
      Gone(shown_, base::ok(command_wire::TrialCardClosed::kHidden));
    }
  }

  bool Covers(const aura::Window& root, const gfx::Point& point) const {
    return showing_ != nullptr && showing_->Covers(root, point);
  }

 private:
  // A pick can be posted just before the card is taken down for something else.
  void Gone(int id,
            base::expected<command_wire::TrialCardClosed, std::string> closed) {
    if (showing_ == nullptr || id != shown_) {
      return;
    }
    showing_.reset();
    std::move(gone_).Run(std::move(closed));
  }

  void LockChanged() {
    if (showing_ != nullptr) {
      showing_->Update();
    }
  }

  std::unique_ptr<Showing> showing_;
  TrialCardGone gone_;
  int shown_ = 0;
};

Card& TheCard() {
  CHECK_CURRENTLY_ON(content::BrowserThread::UI);
  static base::NoDestructor<Card> card;
  return *card;
}

}  // namespace

void ShowTrialCard(const TrialCard& card, TrialCardGone gone) {
  TheCard().Show(card, std::move(gone));
}

void HideTrialCard() {
  TheCard().Hide();
}

bool TrialCardCovers(const aura::Window& root, const gfx::Point& point) {
  return TheCard().Covers(root, point);
}

}  // namespace domicile
