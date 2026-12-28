// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_IN_PAGE_H_
#define COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_IN_PAGE_H_

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/weak_ptr.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/browser/web_view_turns.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "content/public/browser/frame_tree_node_id.h"
#include "content/public/browser/web_contents_observer.h"
#include "ui/gfx/geometry/rect.h"
#include "url/gurl.h"

namespace domicile {

// What an Electron app's <webview> is to the page it shows: the client a
// shell's <webview> is, but in an app window's page (`holder`), which gets no
// shell API. What the page is, its app hears from ElectronPageCalls, so this
// drops it. What the page needs the user for, such as a file, a dialog or a
// date, the shell shows over the app's window, as for the window's own page,
// at the same place on screen. They and it ask in turn: see WebViewTurns.
//
// Lives as long as its pipe. `gone` runs once, when the element's frame goes.
class WebViewInPage final : public mojom::WebViewGuestClient,
                            public content::WebContentsObserver {
 public:
  WebViewInPage(base::WeakPtr<WebViewGuest> holder,
                base::WeakPtr<WebViewGuest> guest,
                content::FrameTreeNodeId frame,
                base::OnceClosure gone);
  WebViewInPage(const WebViewInPage&) = delete;
  WebViewInPage& operator=(const WebViewInPage&) = delete;
  ~WebViewInPage() override;

  // content::WebContentsObserver, over the holder's page:
  void FrameDeleted(content::FrameTreeNodeId frame) override;

  // mojom::WebViewGuestClient:
  void HistoryChanged(bool can_go_back, bool can_go_forward) override {}
  void LoadingChanged(bool is_loading) override {}
  void LoadProgressChanged(double progress) override {}
  void PageChanged(const GURL& url, mojom::WebViewSecurity security) override {}
  void DocumentChanged() override {}
  void UnhandledKeyDown(const std::string& key,
                        const std::string& code,
                        bool alt_key,
                        bool ctrl_key,
                        bool shift_key,
                        bool meta_key,
                        bool repeat) override;
  void KeyDelivered() override;
  void ZoomChanged(double factor) override {}
  void FaviconChanged(const GURL& icon) override {}
  void DescriptionChanged(const std::string& description) override {}
  void TargetUrlChanged(const GURL& url) override {}
  // The app zooms, if anyone does: see WebViewGuest::AppPage.
  void ZoomRequested(bool zoom_in) override {}
  void FileChooserRequested(const GURL& origin,
                            mojom::WebViewFileChooserMode mode,
                            const std::vector<std::string>& accept,
                            std::vector<mojom::WebViewFileTypePtr> types,
                            const std::string& suggested_name,
                            const std::string& home,
                            const std::string& folder,
                            FileChooserRequestedCallback callback) override;
  // Sent for a shell's own page only: this one closes through the desk.
  void CloseRequested() override {}
  void FindChanged(int32_t matches, int32_t active_match) override {}
  void FocusRequested() override;
  // The app places its <webview>: a page in it moves and resizes nothing.
  void BoundsRequested(const gfx::Rect& bounds) override {}
  void ContentSizeChanged(int32_t width, int32_t height) override {}
  // The app draws its pages' context menus, or none.
  void ContextMenuRequested(mojom::WebViewContextMenuPtr menu) override {}
  void PermissionRequested(
      const GURL& origin,
      const std::vector<mojom::WebViewPermission>& permissions,
      PermissionRequestedCallback callback) override;
  void PermissionRequestWithdrawn() override;
  void DeviceRequested(const std::string& title,
                       bool multiple,
                       DeviceRequestedCallback callback) override;
  void DevicesOffered(std::vector<mojom::WebViewDevicePtr> devices) override;
  void DeviceRequestWithdrawn() override;
  void DialogRequested(const GURL& origin,
                       mojom::WebViewDialogType type,
                       const std::string& message,
                       const std::string& default_prompt,
                       DialogRequestedCallback callback) override;
  void DialogWithdrawn() override;
  void ExternalAppRequested(const GURL& url,
                            const GURL& origin,
                            bool may_remember,
                            ExternalAppRequestedCallback callback) override;
  void ExternalAppWithdrawn() override;
  void SignInRequested(const GURL& url,
                       const std::string& realm,
                       bool proxy,
                       bool secure,
                       SignInRequestedCallback callback) override;
  void SignInWithdrawn() override;
  void PromptRequested(mojom::WebViewPromptPtr prompt,
                       PromptRequestedCallback callback) override;
  void PromptWithdrawn() override;
  void PickerRequested(mojom::WebViewPickerPtr picker,
                       PickerRequestedCallback callback) override;
  void PickerWithdrawn() override;
  void IdentityRequested(mojom::WebViewIdentityRequestPtr request,
                         IdentityRequestedCallback callback) override;
  void IdentityWithdrawn() override;
  // The page fills its element, which the app may make fill the window.
  void PageFullscreenChanged(bool fullscreen) override {}
  void WakeLockChanged(bool held) override;
  // The app's page counts the sound of the pages inside it.
  void SoundChanged(bool playing, bool muted) override {}
  void SitePermissionsChanged(
      std::vector<mojom::WebViewSitePermissionPtr> permissions) override {}
  void SitePrivacyChanged(mojom::WebViewSitePrivacyPtr privacy) override {}
  void RenderProcessChanged(mojom::WebViewRenderProcess state,
                            int32_t exit_code) override {}
  void PageFailureChanged(mojom::WebViewPageFailurePtr failure) override {}
  void TooltipChanged(const std::string& text, int32_t x, int32_t y) override;
  // The app decides on its pages' navigations: see
  // WebViewGuest::DecideNavigationsWith.
  void WillNavigate(const GURL& url, WillNavigateCallback callback) override;
  void UnhandledModifierUp(const std::string& key,
                           const std::string& code) override;
  // Only a browser's window gets a new page in place of its own.
  void Replaced(bool unloaded) override {}
  // Nothing picks an element in a page this shows.
  void PickHoverChanged(mojom::PointedElementPtr element,
                        PickHoverChangedCallback callback) override;
  void Picked(mojom::PointedElementPtr element) override {}
  void OutlinesChanged(mojom::PageOutlinesPtr outlines,
                       OutlinesChangedCallback callback) override;

 private:
  // Shows this page's `question` in its turn.
  void Ask(WebViewQuestion question, WebViewGuest::ShowQuestion show);

  // Drops this page's `question`. True if the element shows it.
  bool Withdraw(WebViewQuestion question);

  void ShowDeviceRequest(const std::string& title,
                         bool multiple,
                         DeviceRequestedCallback callback,
                         mojom::WebViewGuestClient& element,
                         base::OnceClosure answered);

  // This page's number in `holder_`'s turns.
  const int asker_;
  const base::WeakPtr<WebViewGuest> holder_;
  const base::WeakPtr<WebViewGuest> guest_;
  const content::FrameTreeNodeId frame_;
  base::OnceClosure gone_;
  // Whether `holder_` counts this page's wake lock.
  bool wake_lock_ = false;
  // The devices found while this page's request for one waits its turn.
  std::optional<std::vector<mojom::WebViewDevicePtr>> devices_;
  base::WeakPtrFactory<WebViewInPage> weak_factory_{this};
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_IN_PAGE_H_
