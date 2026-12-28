// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/web_view_in_page.h"

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/browser/web_view_turns.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/rect.h"

namespace domicile {
namespace {

// Where `point` of `guest`'s page is in `holder`'s. A page whose renderer
// crashed has no view, and what its <webview> asked before may arrive after.
gfx::Point InHolder(const WebViewGuest& holder,
                    const WebViewGuest& guest,
                    const gfx::Point& point) {
  content::RenderWidgetHostView* view =
      guest.contents().GetPrimaryMainFrame()->GetView();
  const bool both_show =
      view != nullptr &&
      holder.contents().GetPrimaryMainFrame()->GetView() != nullptr;
  return both_show ? holder.InPage(*view, point) : point;
}

}  // namespace

WebViewInPage::WebViewInPage(base::WeakPtr<WebViewGuest> holder,
                             base::WeakPtr<WebViewGuest> guest,
                             content::FrameTreeNodeId frame,
                             base::OnceClosure gone)
    : content::WebContentsObserver(&holder->contents()),
      asker_(holder->turns().Join()),
      holder_(std::move(holder)),
      guest_(std::move(guest)),
      frame_(frame),
      gone_(std::move(gone)) {}

WebViewInPage::~WebViewInPage() {
  WakeLockChanged(false);
  // Nobody is left to hear the answers.
  PermissionRequestWithdrawn();
  DeviceRequestWithdrawn();
  DialogWithdrawn();
  SignInWithdrawn();
  PromptWithdrawn();
  IdentityWithdrawn();
  PickerWithdrawn();
  ExternalAppWithdrawn();
}

void WebViewInPage::Ask(WebViewQuestion question,
                        WebViewGuest::ShowQuestion show) {
  // Dropped without a holder, which answers it.
  if (holder_) {
    holder_->AskInTurn(question, asker_, std::move(show));
  }
}

bool WebViewInPage::Withdraw(WebViewQuestion question) {
  return holder_ && holder_->turns().Withdraw(question, asker_);
}

void WebViewInPage::FrameDeleted(content::FrameTreeNodeId frame) {
  if (frame == frame_ && gone_) {
    std::move(gone_).Run();
  }
}

void WebViewInPage::UnhandledKeyDown(const std::string& key,
                                     const std::string& code,
                                     bool alt_key,
                                     bool ctrl_key,
                                     bool shift_key,
                                     bool meta_key,
                                     bool repeat) {
  if (holder_) {
    holder_->element().UnhandledKeyDown(key, code, alt_key, ctrl_key, shift_key,
                                        meta_key, repeat);
  }
}

void WebViewInPage::KeyDelivered() {
  if (holder_) {
    holder_->element().KeyDelivered();
  }
}

void WebViewInPage::FileChooserRequested(
    const GURL& origin,
    mojom::WebViewFileChooserMode mode,
    const std::vector<std::string>& accept,
    std::vector<mojom::WebViewFileTypePtr> types,
    const std::string& suggested_name,
    const std::string& home,
    const std::string& folder,
    FileChooserRequestedCallback callback) {
  if (!holder_) {
    std::move(callback).Run(std::nullopt);
    return;
  }
  holder_->element().FileChooserRequested(
      origin, mode, accept, std::move(types), suggested_name, home, folder,
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                  std::nullopt));
}

void WebViewInPage::FocusRequested() {
  if (holder_) {
    holder_->element().FocusRequested();
  }
}

void WebViewInPage::PermissionRequested(
    const GURL& origin,
    const std::vector<mojom::WebViewPermission>& permissions,
    PermissionRequestedCallback callback) {
  Ask(WebViewQuestion::kPermission,
      base::BindOnce(
          [](const GURL& origin,
             const std::vector<mojom::WebViewPermission>& permissions,
             PermissionRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.PermissionRequested(
                origin, permissions,
                std::move(callback).Then(std::move(answered)));
          },
          origin, permissions,
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                      std::nullopt)));
}

void WebViewInPage::PermissionRequestWithdrawn() {
  if (Withdraw(WebViewQuestion::kPermission)) {
    holder_->element().PermissionRequestWithdrawn();
  }
}

void WebViewInPage::DeviceRequested(const std::string& title,
                                    bool multiple,
                                    DeviceRequestedCallback callback) {
  devices_.reset();
  Ask(WebViewQuestion::kDevice,
      base::BindOnce(&WebViewInPage::ShowDeviceRequest,
                     weak_factory_.GetWeakPtr(), title, multiple,
                     mojo::WrapCallbackWithDefaultInvokeIfNotRun(
                         std::move(callback), std::nullopt)));
}

void WebViewInPage::ShowDeviceRequest(const std::string& title,
                                      bool multiple,
                                      DeviceRequestedCallback callback,
                                      mojom::WebViewGuestClient& element,
                                      base::OnceClosure answered) {
  element.DeviceRequested(title, multiple,
                          std::move(callback).Then(std::move(answered)));
  if (devices_.has_value()) {
    element.DevicesOffered(*std::exchange(devices_, std::nullopt));
  }
}

void WebViewInPage::DevicesOffered(
    std::vector<mojom::WebViewDevicePtr> devices) {
  if (holder_ && holder_->turns().IsUp(WebViewQuestion::kDevice, asker_)) {
    holder_->element().DevicesOffered(std::move(devices));
  } else {
    devices_ = std::move(devices);
  }
}

void WebViewInPage::DeviceRequestWithdrawn() {
  if (Withdraw(WebViewQuestion::kDevice)) {
    holder_->element().DeviceRequestWithdrawn();
  }
}

void WebViewInPage::DialogRequested(const GURL& origin,
                                    mojom::WebViewDialogType type,
                                    const std::string& message,
                                    const std::string& default_prompt,
                                    DialogRequestedCallback callback) {
  // An unanswered beforeunload leaves; any other dialog is canceled.
  const bool leaves = type == mojom::WebViewDialogType::kBeforeunload;
  Ask(WebViewQuestion::kDialog,
      base::BindOnce(
          [](const GURL& origin, mojom::WebViewDialogType type,
             const std::string& message, const std::string& default_prompt,
             DialogRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.DialogRequested(
                origin, type, message, default_prompt,
                std::move(callback).Then(std::move(answered)));
          },
          origin, type, message, default_prompt,
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                      leaves, std::string())));
}

void WebViewInPage::DialogWithdrawn() {
  if (Withdraw(WebViewQuestion::kDialog)) {
    holder_->element().DialogWithdrawn();
  }
}

void WebViewInPage::ExternalAppRequested(
    const GURL& url,
    const GURL& origin,
    bool may_remember,
    ExternalAppRequestedCallback callback) {
  Ask(WebViewQuestion::kExternalApp,
      base::BindOnce(
          [](const GURL& url, const GURL& origin, bool may_remember,
             ExternalAppRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.ExternalAppRequested(
                url, origin, may_remember,
                std::move(callback).Then(std::move(answered)));
          },
          url, origin, may_remember,
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                      false, false)));
}

void WebViewInPage::ExternalAppWithdrawn() {
  if (Withdraw(WebViewQuestion::kExternalApp)) {
    holder_->element().ExternalAppWithdrawn();
  }
}

void WebViewInPage::SignInRequested(const GURL& url,
                                    const std::string& realm,
                                    bool proxy,
                                    bool secure,
                                    SignInRequestedCallback callback) {
  Ask(WebViewQuestion::kSignIn,
      base::BindOnce(
          [](const GURL& url, const std::string& realm, bool proxy, bool secure,
             SignInRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.SignInRequested(
                url, realm, proxy, secure,
                std::move(callback).Then(std::move(answered)));
          },
          url, realm, proxy, secure,
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(
              std::move(callback), false, std::string(), std::string())));
}

void WebViewInPage::SignInWithdrawn() {
  if (Withdraw(WebViewQuestion::kSignIn)) {
    holder_->element().SignInWithdrawn();
  }
}

void WebViewInPage::PromptRequested(mojom::WebViewPromptPtr prompt,
                                    PromptRequestedCallback callback) {
  Ask(WebViewQuestion::kPrompt,
      base::BindOnce(
          [](mojom::WebViewPromptPtr prompt, PromptRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.PromptRequested(
                std::move(prompt),
                std::move(callback).Then(std::move(answered)));
          },
          std::move(prompt),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(
              std::move(callback), false, 0, std::string())));
}

void WebViewInPage::PromptWithdrawn() {
  if (Withdraw(WebViewQuestion::kPrompt)) {
    holder_->element().PromptWithdrawn();
  }
}

void WebViewInPage::PickerRequested(mojom::WebViewPickerPtr picker,
                                    PickerRequestedCallback callback) {
  if (holder_ && guest_) {
    picker->anchor.set_origin(
        InHolder(*holder_, *guest_, picker->anchor.origin()));
  }
  Ask(WebViewQuestion::kPicker,
      base::BindOnce(
          [](mojom::WebViewPickerPtr picker, PickerRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.PickerRequested(
                std::move(picker),
                std::move(callback).Then(std::move(answered)));
          },
          std::move(picker),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                      false, std::string())));
}

void WebViewInPage::PickerWithdrawn() {
  if (Withdraw(WebViewQuestion::kPicker)) {
    holder_->element().PickerWithdrawn();
  }
}

void WebViewInPage::IdentityRequested(mojom::WebViewIdentityRequestPtr request,
                                      IdentityRequestedCallback callback) {
  Ask(WebViewQuestion::kIdentity,
      base::BindOnce(
          [](mojom::WebViewIdentityRequestPtr request,
             IdentityRequestedCallback callback,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.IdentityRequested(
                std::move(request),
                std::move(callback).Then(std::move(answered)));
          },
          std::move(request),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(
              std::move(callback), mojom::WebViewIdentityAction::kNone, 0)));
}

void WebViewInPage::IdentityWithdrawn() {
  if (Withdraw(WebViewQuestion::kIdentity)) {
    holder_->element().IdentityWithdrawn();
  }
}

void WebViewInPage::WakeLockChanged(bool held) {
  if (holder_ && held != wake_lock_) {
    holder_->WakeLockInside(held);
  }
  wake_lock_ = held;
}

void WebViewInPage::TooltipChanged(const std::string& text,
                                   int32_t x,
                                   int32_t y) {
  if (holder_ && guest_) {
    const gfx::Point at = InHolder(*holder_, *guest_, gfx::Point(x, y));
    holder_->element().TooltipChanged(text, at.x(), at.y());
  }
}

void WebViewInPage::WillNavigate(const GURL& url,
                                 WillNavigateCallback callback) {
  std::move(callback).Run(true);
}

void WebViewInPage::UnhandledModifierUp(const std::string& key,
                                        const std::string& code) {
  if (holder_) {
    holder_->element().UnhandledModifierUp(key, code);
  }
}

void WebViewInPage::PickHoverChanged(mojom::PointedElementPtr element,
                                     PickHoverChangedCallback callback) {
  std::move(callback).Run();
}

void WebViewInPage::OutlinesChanged(mojom::PageOutlinesPtr outlines,
                                    OutlinesChangedCallback callback) {
  std::move(callback).Run();
}

}  // namespace domicile
