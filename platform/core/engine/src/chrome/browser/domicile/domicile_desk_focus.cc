// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_desk_focus.h"

#include <deque>
#include <memory>
#include <optional>
#include <string>
#include <utility>

#include "base/check.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/logging.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/task/bind_post_task.h"
#include "base/task/single_thread_task_runner.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_window_controller.h"
#include "components/domicile/browser/control_channel.h"
#include "components/domicile/browser/desk_focus.h"
#include "components/domicile/browser/desk_focus_owner.h"
#include "components/domicile/browser/desk_lock.h"
#include "components/domicile/browser/desk_serial.h"
#include "components/domicile/browser/held_modifiers.h"
#include "components/domicile/browser/shortcut_registry.h"
#include "components/domicile/browser/window_left_page.h"
#include "components/input/native_web_keyboard_event.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"
#include "content/public/browser/domicile_focus_owner.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_observer.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_observer.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/mojom/input/input_event_result.mojom-shared.h"
#include "ui/base/ime/domicile/desk_input_method.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/dom/keycode_converter.h"

namespace domicile {
namespace {

class ShellPageFocus : public content::DomicileFocusOwner,
                       public content::WebContentsObserver,
                       public content::RenderWidgetHost::InputEventObserver,
                       public content::RenderWidgetHostObserver,
                       public DeskFocusOwner::Client {
 public:
  explicit ShellPageFocus(content::WebContents* page)
      : content::WebContentsObserver(page),
        page_(page),
        owner_(*this, ShortcutRegistry::Get(), DeskLock::IsLocked()) {
    Observe(page->GetPrimaryMainFrame()->GetRenderWidgetHost());
  }

  ~ShellPageFocus() override {
    ControlChannel::DropOwnerSends(shell_page_);
    Observe(nullptr);
  }

  void SetLocked(bool locked) {
    owner_.SetLocked(locked, base::TimeTicks::Now());
    if (locked) {
      content::FocusDomicileShellPage(page_);
    }
  }

  // What the shell's channel heard, in its order. The shell says it handled
  // an event or marked its input on this channel, but a <webview> it focused
  // meanwhile tells the browser on the frame's channel: that goes first, so
  // the keys after the event reach the page it focused.
  void Hear(const DeskFocusLine& line) {
    heard_.push_back(line);
    if (heard_.size() == 1) {
      HandleHeard();
    }
  }

  void HandleHeard() {
    while (!heard_.empty()) {
      const DeskFocusLine::Kind kind = heard_.front().kind;
      if (!after_frame_ && (kind == DeskFocusLine::Kind::kEventHandled ||
                            kind == DeskFocusLine::Kind::kInputMarked)) {
        // A shell that hangs now would hold the compositor's lines behind this
        // one too.
        frame_overdue_timer_.Start(
            FROM_HERE, kAnswerTime,
            base::BindOnce(&ShellPageFocus::FrameCaughtUp,
                           base::Unretained(this), ++frame_wait_));
        content::DomicileAfterFrameMessages(
            page_, base::BindOnce(&ShellPageFocus::FrameCaughtUp,
                                  weak_factory_.GetWeakPtr(), frame_wait_));
        return;
      }
      after_frame_ = false;
      const DeskFocusLine line = std::move(heard_.front());
      heard_.pop_front();
      Handle(line);
    }
  }

  void FrameCaughtUp(uint64_t wait) {
    if (wait != frame_wait_ || after_frame_) {
      return;
    }
    frame_overdue_timer_.Stop();
    ++frame_wait_;
    after_frame_ = true;
    HandleHeard();
  }

  void Handle(const DeskFocusLine& line) {
    switch (line.kind) {
      case DeskFocusLine::Kind::kRequested:
        owner_.Requested(line.window, line.serial);
        break;
      case DeskFocusLine::Kind::kCompositorFocused:
        owner_.CompositorFocused(line.window);
        break;
      case DeskFocusLine::Kind::kClosed:
        owner_.Closed(line.window);
        break;
      case DeskFocusLine::Kind::kInhibits:
        owner_.Inhibits(line.window, line.inhibits);
        break;
      case DeskFocusLine::Kind::kCompositorReplaced:
        owner_.CompositorReplaced();
        break;
      case DeskFocusLine::Kind::kChannelBound:
        owner_.ChannelBound();
        break;
      case DeskFocusLine::Kind::kShellEvent:
        owner_.ShellEvent(line.serial);
        EventSent(line.serial);
        break;
      case DeskFocusLine::Kind::kEventHandled:
        owner_.EventHandled(line.serial);
        break;
      case DeskFocusLine::Kind::kInputMarked:
        while (!shell_keys_.empty() &&
               shell_keys_.front().first <= line.serial) {
          const uint64_t key = shell_keys_.front().second;
          shell_keys_.pop_front();
          owner_.EventHandled(key);
        }
        owner_.ShellAnswered();
        break;
      case DeskFocusLine::Kind::kMarkOverdue:
        ShellOverdue();
        break;
    }
  }

  // The shell claimed the chord of the key that is going now.
  void ChordClaimed() { EventSent(owner_.ChordClaimed()); }

  // The shell's page shows `window` nowhere any more: a switch of workspace,
  // or a closed window's <app> taken off.
  void LeftPage(const std::string& window) { owner_.LeftPage(window); }

  // Browser window `closed` left the desk. Its page lives on while the shell
  // animates it out.
  void BrowserWindowClosed(const content::WebContents& closed) {
    for (content::WebContents* at = pressed_page_.get(); at != nullptr;
         at = at->GetOuterWebContents()) {
      if (at == &closed) {
        owner_.PressedPageClosed(pressed_);
        return;
      }
    }
  }

  // content::DomicileFocusOwner:
  uint64_t PressStarted() override { return owner_.PressStarted(); }

  uint64_t PressLanded(uint64_t press,
                       content::WebContents* landed,
                       base::OnceClosure focus) override {
    const uint64_t number =
        owner_.PressLanded(press,
                           landed == nullptr ? DeskFocus::Landed::kNowhere
                           : landed == page_ ? DeskFocus::Landed::kShell
                                             : DeskFocus::Landed::kGuest,
                           std::move(focus));
    if (landed != nullptr && landed != page_) {
      pressed_page_ = landed->GetWeakPtr();
      pressed_ = press;
    }
    if (number != 0) {
      content::GetUIThreadTaskRunner({})->PostDelayedTask(
          FROM_HERE,
          base::BindOnce(&ShellPageFocus::Overdue, weak_factory_.GetWeakPtr(),
                         number),
          kAnswerTime);
    }
    return number;
  }

  void PressFinished() override { owner_.PressFinished(); }

  void PressAnswered(uint64_t press,
                     bool takes,
                     const std::string& window) override {
    owner_.PressAnswered(press, takes, window);
  }

  void PressAcked(uint64_t press) override { owner_.PressAcked(press); }

  bool KeyMustWait() override { return owner_.KeyMustWait(); }

  uint64_t InputSerial() override { return DeskSerial::Current(); }

  void HoldKey(base::OnceClosure send) override {
    owner_.HoldKey(std::move(send));
  }

  bool TakeKey(const input::NativeWebKeyboardEvent& event) override {
    using Type = blink::WebInputEvent::Type;
    using Kind = DeskFocusOwner::KeyEvent::Kind;
    return owner_.TakeKey(DeskFocusOwner::KeyEvent{
        .kind = event.GetType() == Type::kChar ? Kind::kChar
                : event.GetType() == Type::kRawKeyDown ||
                        event.GetType() == Type::kKeyDown
                    ? Kind::kPress
                    : Kind::kRelease,
        .evdev = static_cast<uint32_t>(ui::KeycodeConverter::DomCodeToEvdevCode(
            static_cast<ui::DomCode>(event.dom_code))),
        .modifiers =
            {.held = HeldModifiers(event),
             .alt_gr =
                 (event.GetModifiers() & blink::WebInputEvent::kAltGrKey) != 0,
             .caps_lock = (event.GetModifiers() &
                           blink::WebInputEvent::kCapsLockOn) != 0,
             .num_lock = (event.GetModifiers() &
                          blink::WebInputEvent::kNumLockOn) != 0},
        .repeat =
            (event.GetModifiers() & blink::WebInputEvent::kIsAutoRepeat) != 0,
        .modifier = ui::KeycodeConverter::IsDomKeyForModifier(
            ui::DomKey(event.dom_key)),
        .time = event.TimeStamp(),
    });
  }

  bool TakeText(base::TimeTicks typed) override {
    return owner_.TakeText(typed);
  }

  // content::WebContentsObserver: a shell renderer that went away, or a shell
  // document that replaced the one pressed, answers nothing more.
  void PrimaryMainFrameRenderProcessGone(
      base::TerminationStatus status) override {
    owner_.ShellReloading();
    owner_.AnswersGone();
  }

  // Before the renderer replaces the document, and so before its <app>s go.
  void ReadyToCommitNavigation(content::NavigationHandle* navigation) override {
    if (navigation->IsInPrimaryMainFrame() && !navigation->IsSameDocument()) {
      owner_.ShellReloading();
    }
  }

  void PrimaryPageChanged(content::Page& page) override {
    owner_.AnswersGone();
    const Page before = std::exchange(shell_page_, ShellPage());
    ControlChannel::MoveOwnerSends(before, shell_page_);
    input_since_mark_ = false;
    content::GetIOThreadTaskRunner({})->PostTask(
        FROM_HERE, base::BindOnce(&ControlChannel::FinishOwnerSends, before));
  }

  void RenderFrameHostChanged(content::RenderFrameHost* old_host,
                              content::RenderFrameHost* new_host) override {
    if (new_host && new_host->IsInPrimaryMainFrame()) {
      Observe(new_host->GetRenderWidgetHost());
    }
  }

  // content::RenderWidgetHost::InputEventObserver, on the shell's own widget:
  // pointer input its renderer may forward to a window, and its acks.
  void OnInputEvent(const content::RenderWidgetHost& widget,
                    const blink::WebInputEvent& event,
                    InputEventSource source) override {
    if (!blink::WebInputEvent::IsKeyboardEventType(event.GetType())) {
      input_since_mark_ = true;
    }
  }

  void OnInputEventAck(const content::RenderWidgetHost& widget,
                       blink::mojom::InputEventResultSource source,
                       blink::mojom::InputEventResultState state,
                       const blink::WebInputEvent& event) override {
    if (source == blink::mojom::InputEventResultSource::kMainThread) {
      owner_.ShellAnswered();
    }
    // Posted: the router updates its queues after it tells observers.
    if (keys_wait_for_input_) {
      content::GetUIThreadTaskRunner({})->PostTask(
          FROM_HERE, base::BindOnce(&ShellPageFocus::InputSettled,
                                    weak_factory_.GetWeakPtr()));
    }
  }

  // content::RenderWidgetHostObserver:
  void RenderWidgetHostDestroyed(content::RenderWidgetHost* widget) override {
    if (widget == observed_) {
      Observe(nullptr);
    }
  }

  // Aura's focus left the shell's view: the releases of keys held for a
  // window will not reach it.
  void OnWebContentsLostFocus(
      content::RenderWidgetHost* render_widget_host) override {
    if (render_widget_host ==
        page_->GetPrimaryMainFrame()->GetRenderWidgetHost()) {
      owner_.FocusLeft();
    }
  }

  // DeskFocusOwner::Client:
  Page ShellPage() const override {
    const content::GlobalRenderFrameHostId id =
        page_->GetPrimaryMainFrame()->GetGlobalId();
    return Page{id.child_id.value(), id.frame_routing_id};
  }

  void SendFocus(const std::string& window) override {
    ToChannel(base::BindOnce(
        [](const std::string& window, ControlChannel* channel) {
          channel->SendFocus(window);
        },
        window));
  }

  void TellFocusRefused(const std::string& window) override {
    ToChannel(base::BindOnce(
        [](const std::string& window, ControlChannel* channel) {
          channel->TellFocusRefused(window);
        },
        window));
  }

  void TellInhibits(bool inhibits) override {
    ToChannel(base::BindOnce(
        [](bool inhibits, ControlChannel* channel) {
          channel->SetKeyboardWindowInhibits(inhibits);
        },
        inhibits));
  }

  void TellWindowHasKeys(bool has) override {
    ui::DeskInputMethod::Get().SetWindowHasKeys(has);
    if (has) {
      DomicileWindowController::FocusLeft();
    } else {
      DomicileWindowController::FocusCameBack();
    }
  }

  void SendKey(const std::string& window,
               uint32_t keycode,
               bool down,
               bool delivered,
               const std::optional<KeyModifiers>& modifiers) override {
    // The window hears the key after the pointer input the shell's renderer
    // forwards to windows from before it: the channel holds the key until the
    // renderer says it handled that input, unless the renderer is silent.
    uint64_t mark = 0;
    if (input_since_mark_) {
      input_since_mark_ = false;
      mark = ++last_mark_;
    }
    ToChannel(base::BindOnce(
                  [](const std::string& window, uint32_t keycode, bool down,
                     bool delivered,
                     const std::optional<KeyModifiers>& modifiers,
                     ControlChannel* channel) {
                    channel->SendKey(window, keycode, down, modifiers);
                    if (delivered) {
                      channel->TellKeyDelivered(window);
                    }
                  },
                  window, keycode, down, delivered, modifiers),
              owner_.ShellSilent() ? 0 : mark,
              down ? std::optional(base::TimeTicks::Now() + kLongestReload)
                   : std::nullopt);
    // Asked after the send is queued, so the channel holds the key before the
    // renderer can say the mark.
    if (mark != 0) {
      content::DomicileRequestInputMark(page_, mark);
    }
  }

  // Asked once the key went: content sends it to the renderer after the owner
  // takes its turn, and the mark must follow the key.
  void MarkShellKey(uint64_t key) override {
    // The mark follows every input the renderer got so far.
    input_since_mark_ = false;
    const uint64_t mark = ++last_mark_;
    shell_keys_.emplace_back(mark, key);
    EventSent(key);
    content::GetUIThreadTaskRunner({})->PostTask(
        FROM_HERE, base::BindOnce(
                       [](base::WeakPtr<ShellPageFocus> self, uint64_t mark) {
                         if (self) {
                           content::DomicileRequestInputMark(self->page_, mark);
                         }
                       },
                       weak_factory_.GetWeakPtr(), mark));
  }

  uint64_t KeyTarget() override {
    content::RenderFrameHost* frame = page_->GetFocusedFrame();
    return frame == nullptr
               ? 0
               : reinterpret_cast<uintptr_t>(
                     content::WebContents::FromRenderFrameHost(frame));
  }

  uint64_t ShellKeyTarget() override {
    return reinterpret_cast<uintptr_t>(page_.get());
  }

  void FocusShell() override { content::FocusDomicileShellPage(page_); }

  bool ShellInputUnmarked() override { return input_since_mark_; }

  bool InputPending() override {
    keys_wait_for_input_ = content::DomicileInputPending(page_);
    if (!keys_wait_for_input_) {
      input_overdue_timer_.Stop();
    } else if (!input_overdue_timer_.IsRunning()) {
      input_overdue_timer_.Start(FROM_HERE, kAnswerTime, this,
                                 &ShellPageFocus::InputOverdue);
    }
    return keys_wait_for_input_;
  }

 private:
  // Every key waits for a press on the shell until its renderer answers, so a
  // shell that hangs would hold every key, a browser page's too. Longer than
  // any answer a working shell gives: a press takes it a few milliseconds.
  static constexpr base::TimeDelta kAnswerTime = base::Seconds(1);

  // A key press waits this long for a reloading shell's channel. A window must
  // not type it long after the person did.
  static constexpr base::TimeDelta kLongestReload = base::Seconds(10);

  void Overdue(uint64_t press) { owner_.PressOverdue(press); }

  void ShellOverdue() {
    // The keys it holds the input's wait for go now.
    input_overdue_timer_.Stop();
    owner_.ShellOverdue();
  }

  // The keys after event `serial` wait for the shell as long as for a press.
  void EventSent(uint64_t serial) {
    content::GetUIThreadTaskRunner({})->PostDelayedTask(
        FROM_HERE,
        base::BindOnce(&ShellPageFocus::EventOverdue,
                       weak_factory_.GetWeakPtr(), serial),
        kAnswerTime);
  }

  void EventOverdue(uint64_t serial) { owner_.EventOverdue(serial); }

  void InputSettled() { owner_.InputSettled(); }

  // The browser held the shell's input for longer than a working renderer
  // takes to acknowledge it: the keys waiting for it go.
  void InputOverdue() {
    LOG(WARNING) << "domicile: the shell's input was not acknowledged in "
                    "time; the keys waiting for it go";
    ShellOverdue();
  }

  void Observe(content::RenderWidgetHost* widget) {
    if (widget == observed_) {
      return;
    }
    if (observed_) {
      observed_->RemoveInputEventObserver(this);
      observed_->RemoveObserver(this);
    }
    observed_ = widget;
    if (observed_) {
      observed_->AddInputEventObserver(this);
      observed_->AddObserver(this);
    }
  }

  // Runs `send` with the shell's channel, on the channel's thread, once the
  // renderer said `mark` (0: at once). Queued in order, so the compositor
  // hears the focus and the keys in the order the owner decided them, and
  // before the pointer input the renderer forwards after this.
  void ToChannel(base::OnceCallback<void(ControlChannel*)> send,
                 uint64_t mark = 0,
                 std::optional<base::TimeTicks> expires = std::nullopt) {
    const Page page = shell_page_;
    ControlChannel::QueueFromOwner(page, mark, std::move(send), expires);
    content::GetIOThreadTaskRunner({})->PostTask(
        FROM_HERE, base::BindOnce(&ControlChannel::TakeOwnerSends, page));
  }

  const raw_ptr<content::WebContents> page_;
  // The shell's main frame, whose channel takes what the owner sends.
  Page shell_page_ = ShellPage();
  DeskFocusOwner owner_;
  // The browser page the last press on one landed in, and that press.
  base::WeakPtr<content::WebContents> pressed_page_;
  DeskFocus::Serial pressed_ = 0;
  // The shell's widget, whose input and acks this watches.
  raw_ptr<content::RenderWidgetHost> observed_ = nullptr;
  // Whether the shell's renderer got pointer input since the last key for a
  // window asked it for a mark.
  bool input_since_mark_ = false;
  uint64_t last_mark_ = 0;
  // The marks asked after keys for the shell's document, oldest first, with
  // each key's serial.
  std::deque<std::pair<uint64_t, uint64_t>> shell_keys_;
  // The shell's lines not yet handed to the owner, and whether the frame's
  // channel caught up for the first of them.
  std::deque<DeskFocusLine> heard_;
  bool after_frame_ = false;
  // Which wait for the frame's channel this is, so a late answer to one ends
  // no other.
  uint64_t frame_wait_ = 0;
  base::OneShotTimer frame_overdue_timer_;
  // Whether the owner holds keys for the shell's input in the browser.
  bool keys_wait_for_input_ = false;
  base::OneShotTimer input_overdue_timer_;
  base::WeakPtrFactory<ShellPageFocus> weak_factory_{this};
};

// The owner of shell frame `page`'s focus, made if need be, or null once the
// frame is gone.
ShellPageFocus* OwnerOf(const Page& page) {
  content::RenderFrameHost* frame =
      content::RenderFrameHost::FromID(page.process, page.frame);
  if (frame == nullptr) {
    return nullptr;
  }
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(frame);
  OwnShellPageFocus(contents);
  // Only this file sets the owner, and only to a ShellPageFocus.
  return static_cast<ShellPageFocus*>(content::GetDomicileFocusOwner(contents));
}

void ShellPageLocked(const Page& page, bool locked) {
  if (ShellPageFocus* owner = OwnerOf(page)) {
    owner->SetLocked(locked);
  }
}

void ShellPageLeft(const Page& page, const std::string& window) {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  // A document the shell replaced can be told of late.
  if (ShellPageFocus* owner = OwnerOf(page);
      owner && owner->ShellPage() == page) {
    owner->LeftPage(window);
  }
}

void ShellPageClaimed(const Page& page) {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  if (ShellPageFocus* owner = OwnerOf(page)) {
    owner->ChordClaimed();
  }
}

void ShellPageHeard(const Page& page, const DeskFocusLine& line) {
  if (ShellPageFocus* owner = OwnerOf(page)) {
    owner->Hear(line);
  }
}

}  // namespace

void OwnShellPageFocus(content::WebContents* contents) {
  if (content::GetDomicileFocusOwner(contents) != nullptr) {
    return;
  }
  content::SetDomicileFocusOwner(contents,
                                 std::make_unique<ShellPageFocus>(contents));
}

void BrowserWindowClosed(const content::WebContents& closed) {
  content::WebContents* shell = DeskShellContents();
  if (shell == nullptr) {
    return;
  }
  if (content::DomicileFocusOwner* owner =
          content::GetDomicileFocusOwner(shell)) {
    static_cast<ShellPageFocus*>(owner)->BrowserWindowClosed(closed);
  }
}

void StartDeskFocus() {
  SetDeskLockedSink(base::BindPostTask(content::GetUIThreadTaskRunner({}),
                                       base::BindRepeating(&ShellPageLocked)));
  SetDeskFocusSink(base::BindPostTask(content::GetUIThreadTaskRunner({}),
                                      base::BindRepeating(&ShellPageHeard)));
  SetWindowLeftPageSink(base::BindRepeating(&ShellPageLeft));
  ShortcutRegistry::Get().SetClaimedSink(
      base::BindRepeating(&ShellPageClaimed));
}

}  // namespace domicile
