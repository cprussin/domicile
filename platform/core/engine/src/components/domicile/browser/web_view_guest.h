// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_GUEST_H_
#define COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_GUEST_H_

#include <cstdint>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "base/callback_list.h"
#include "base/cancelable_callback.h"
#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/scoped_observation.h"
#include "base/timer/timer.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "components/content_settings/core/browser/content_settings_observer.h"
#include "components/content_settings/core/browser/host_content_settings_map.h"
#include "components/domicile/browser/browser_profiles.h"
#include "components/domicile/browser/given_captures.h"
#include "components/domicile/browser/guest_dialogs.h"
#include "components/domicile/browser/login_page.h"
#include "components/domicile/browser/paced_report.h"
#include "components/domicile/browser/page_element_picker.h"
#include "components/domicile/browser/page_places.h"
#include "components/domicile/browser/picker_turns.h"
#include "components/domicile/browser/screen_choice.h"
#include "components/domicile/browser/screen_grant.h"
#include "components/domicile/browser/shell_package.h"
#include "components/domicile/browser/web_view_partition.h"
#include "components/domicile/browser/web_view_turns.h"
#include "components/domicile/common/written_lines.h"
#include "components/domicile/mojom/page_elements.mojom.h"
#include "components/domicile/mojom/page_login.mojom.h"
#include "components/domicile/mojom/page_matches.mojom.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "components/input/native_web_keyboard_event.h"
#include "components/zoom/zoom_controller.h"
#include "components/zoom/zoom_observer.h"
#include "content/public/browser/browser_plugin_guest_delegate.h"
#include "content/public/browser/context_menu_params.h"
#include "content/public/browser/download_manager.h"
#include "content/public/browser/file_select_listener.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/host_zoom_map.h"
#include "content/public/browser/invalidate_type.h"
#include "content/public/browser/javascript_dialog_manager.h"
#include "content/public/browser/keyboard_event_processing_result.h"
#include "content/public/browser/media_stream_request.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/weak_document_ptr.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_delegate.h"
#include "content/public/browser/web_contents_observer.h"
#include "content/public/common/referrer.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "mojo/public/cpp/bindings/pending_remote.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/receiver_set.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "third_party/blink/public/common/page_state/page_state.h"
#include "third_party/blink/public/common/tokens/tokens.h"
#include "third_party/blink/public/mojom/choosers/file_chooser.mojom-forward.h"
#include "third_party/blink/public/mojom/favicon/favicon_url.mojom-forward.h"
#include "third_party/blink/public/mojom/mediastream/media_stream.mojom-shared.h"
#include "ui/base/cursor/cursor.h"
#include "ui/base/mojom/window_open_disposition.mojom-shared.h"
#include "ui/base/page_transition_types.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/vector2d_f.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/size.h"

class SkBitmap;
#include "url/gurl.h"
#include "url/origin.h"

namespace content {
class BrowserContext;
class NavigationHandle;
class RenderWidgetHost;
class RenderWidgetHostView;
}  // namespace content

namespace network {
class ResourceRequestBody;
}  // namespace network

namespace domicile {

// Called on a new guest's WebContents before it is attached, so //chrome can
// add its tab helpers. A callback because this target must not depend on
// //chrome. See //chrome/browser/domicile/domicile_tab_helpers.h.
using GuestCreatedCallback =
    base::RepeatingCallback<void(content::WebContents&)>;

// Whether the document a <webview> is in may do what a permission allows. A
// callback for the same reason. See
// //chrome/browser/domicile/domicile_shell_package.h.
using MayCallback = base::RepeatingCallback<bool(const PermissionUse&)>;

class EscapeWatch;
class WebViewGuest;
struct GuestLoadOptions;

// Where a copy of a guest's history goes: one step back or forward, as
// Chrome's buttons step, or the entry at `index`, as its history menus pick.
struct HistoryStep {
  enum class Kind { kBack, kForward, kEntry };
  Kind kind;
  // The entry's index in the source's history, for kEntry. The copy keeps the
  // source's indices.
  int index = 0;
};

// How a window's page moved to another browser profile loads there. See
// WebViewGuest::MoveHistoryFrom.
struct PageMove {
  enum class Kind {
    // Reloads the page's current entry: the user moved it.
    kReload,
    // Loads `url` after the page's current entry, as the link or the address
    // bar that took it to another profile's site would have.
    kNavigate,
    // Takes `offset` steps through its history, as back or forward to
    // another profile's site would have.
    kHistory,
  };

  Kind kind = Kind::kReload;
  GURL url;
  content::Referrer referrer;
  std::optional<url::Origin> initiator_origin;
  ui::PageTransition transition = ui::PAGE_TRANSITION_LINK;
  int offset = 0;
};

// Holds the desk's browser windows, one per profile. Implemented in //chrome
// (//chrome/browser/domicile/domicile_browser_windows.h) because a window's
// page is a tab, and tab helpers live in //chrome.
//
// //chrome sets it once, with SetBrowserWindowHost, before any shell can bind
// a WebViewGuestHost.
class BrowserWindowHost {
 public:
  virtual ~BrowserWindowHost() = default;

  // Opens a browser window at `url` in `context`'s desk and `partition`, for
  // `from`: a page's new window or an extension's tabs.create. Its load carries
  // `load`. Returns it, or null when there is no shell to own it. `behind` is
  // the listed window's `opens_behind`; see mojom::BrowserWindow.
  virtual WebViewGuest* Open(
      content::BrowserContext& context,
      NewWindowFrom from,
      const GURL& url,
      const GuestLoadOptions& load,
      const std::optional<WebViewPartition>& partition,
      bool behind) = 0;

  // Opens a browser window with a copy of `source`'s history, in its context
  // and partition, and takes `step` there. See
  // mojom::WebViewGuest.GoBackInNewWindow and GoToHistoryEntryInNewWindow.
  virtual void OpenHistoryStep(WebViewGuest& source, HistoryStep step) = 0;

  // Makes a browser window for a page's `window.open()` or `target="_blank"`
  // from content's `params`, which name the opener and the window. Content
  // holds the page until it shows it with AdoptOpenedWindow. `electron` when
  // the page is an Electron app's, whose window this is then to be.
  virtual std::unique_ptr<content::WebContents> MakeOpenedWindow(
      const content::WebContents::CreateParams& params,
      bool electron) = 0;

  // Lists the window MakeOpenedWindow made, now that content shows it.
  // `target_url` is the address content navigates it to next; the list shows
  // it until the window's first navigation. `size` is the size the page asked
  // for, empty on an axis it left unset. `opener` is the browser window whose
  // page opened it, empty for a `<webview>` that is no window. `behind` is as
  // for Open.
  virtual void AdoptOpenedWindow(std::unique_ptr<content::WebContents> contents,
                                 const GURL& target_url,
                                 const gfx::Size& size,
                                 const std::string& opener,
                                 bool behind) = 0;

  // Opens popup window `window_id`'s one tab at `url`, for an extension's
  // chrome.windows.create. `width` and `height` are the requested size, or 0.
  // Its load carries `load`. False with no shell to show it.
  virtual bool OpenPopupWindow(content::BrowserContext& context,
                               int window_id,
                               const GURL& url,
                               int width,
                               int height,
                               const GuestLoadOptions& load) = 0;

  // Closes window `id`. The list updates immediately and the page is
  // destroyed on a later task, since the caller is usually that window's own
  // WebContents.
  virtual void Close(content::BrowserContext& context,
                     const std::string& id) = 0;

  // Returns window `id` in `context`, or null.
  virtual WebViewGuest* Find(content::BrowserContext& context,
                             const std::string& id) = 0;

  // Lists the window whose page `page` is as shared (BrowserWindow.shared)
  // until the returned runner runs. `stop` ends the share, for
  // mojom::BrowserWindows.StopSharing. A page that is no window lists nothing.
  virtual base::ScopedClosureRunner Share(content::WebContents& page,
                                          base::RepeatingClosure stop) = 0;

  // The browser profile window `guest`'s page moves to as the user takes it
  // from `from` to `to`, or nothing when it stays: never for a private page
  // or an app window. See RouteNavigation in browser_profiles.h.
  virtual std::optional<std::string> ProfileToMoveTo(WebViewGuest& guest,
                                                     const GURL& from,
                                                     const GURL& to) = 0;

  // Moves window `guest`'s page to browser profile `profile`: a new page
  // under the same window id takes its place, given its history and loaded
  // as `move` says, and `guest` is destroyed on a later task. See
  // mojom::BrowserWindows.Reopen. False when `guest` stays, as with a profile
  // the desk no longer has.
  virtual bool Reopen(WebViewGuest& guest,
                      const std::string& profile,
                      const PageMove& move) = 0;

  // The browser profile `context` is.
  virtual std::string ProfileOf(content::BrowserContext& context) = 0;

  // The context a page of the guest `owner` owns is made in: browser profile
  // `profile`'s, made on first use. Empty `profile` is `owner` itself, the
  // default profile, or with `private_browsing` the default private
  // profile's. A profile the desk does not have is the default one, or the
  // default private one: a private page is never made outside a private
  // profile. See docs/architecture/BROWSER-PROFILES.md.
  virtual content::BrowserContext& ContextFor(content::BrowserContext& owner,
                                              bool private_browsing,
                                              const std::string& profile) = 0;

  // Runs `ready` once ContextFor's context for these can be made without
  // blocking: at once when its browser profile is loaded, else once its load
  // ends. Calls ContextFor in `ready`, not before.
  virtual void WhenContextReady(content::BrowserContext& owner,
                                bool private_browsing,
                                const std::string& profile,
                                base::OnceClosure ready) = 0;

  // A private guest's page was made in, or destroyed from, `context`, an
  // off-the-record context. Its private profile ends when every page made in
  // it has been destroyed.
  virtual void PrivatePageOpened(content::BrowserContext& context) = 0;
  virtual void PrivatePageClosed(content::BrowserContext& context) = 0;

  // The folder a page in `context` last had a file picked from, the home or
  // empty before the first, and what sets it. A private one's ends with its
  // profile.
  virtual base::FilePath LastPickedFolder(content::BrowserContext& context) = 0;
  virtual void SetLastPickedFolder(content::BrowserContext& context,
                                   const base::FilePath& folder) = 0;

  // `page` is about to show a login form of Domicile's own (AskForLogin), at
  // a site's address the user never visited: record no visits from now on.
  virtual void LoginPageOpening(content::WebContents& page) = 0;
};

// Opens DevTools on `frame`'s page, at `root_point` (a context menu's click,
// in root view coordinates) when given. Provided by //chrome, which owns the
// DevTools front end: see //chrome/browser/domicile/domicile_devtools.h.
using InspectCallback =
    base::RepeatingCallback<void(content::RenderFrameHost& frame,
                                 std::optional<gfx::Point> root_point)>;

// Adds `word` to `context`'s own spelling dictionary, for a menu's
// kAddToDictionary. Provided by //chrome, which owns spell checking: see
// //chrome/browser/domicile/domicile_spellcheck.h.
using AddToDictionaryCallback =
    base::RepeatingCallback<void(content::BrowserContext& context,
                                 const std::string& word)>;

// The extension items of one context menu, and what runs them. Provided by
// //chrome, which owns chrome.contextMenus: see
// //chrome/browser/domicile/domicile_extension_menus.h.
class GuestExtensionMenu {
 public:
  virtual ~GuestExtensionMenu() = default;

  // The entries, as WebViewContextMenu::extension_items.
  virtual const std::string& json() const = 0;

  // Runs entry `item` on `page`, for the click in `frame` the menu was for.
  virtual void Run(int item,
                   content::WebContents& page,
                   content::RenderFrameHost& frame) = 0;
};

// The extension items for a right click in `page`. Never null.
using ExtensionMenusCallback =
    base::RepeatingCallback<std::unique_ptr<GuestExtensionMenu>(
        content::WebContents& page,
        const content::ContextMenuParams& params)>;

// Runs once with an extension's answer.
using ExtensionSuggested =
    base::OnceCallback<void(mojom::WebViewExtensionSuggestionsPtr)>;

// One page's extensions with an address bar keyword, and the user's typing
// after one. Provided by //chrome, which owns chrome.omnibox: see
// //chrome/browser/domicile/domicile_extension_keywords.h.
class GuestExtensionKeywords {
 public:
  virtual ~GuestExtensionKeywords() = default;

  // As WebViewGuest's calls of the same names.
  virtual std::vector<mojom::WebViewExtensionKeywordPtr> List() = 0;
  virtual void Suggest(const std::string& id,
                       const std::string& text,
                       ExtensionSuggested suggested) = 0;
  virtual void Enter(const std::string& id, const std::string& text) = 0;
  virtual void Stop() = 0;
};

// The keywords of the extensions in `page`'s profile. Never null, and gone
// before the page is.
using ExtensionKeywordsCallback =
    base::RepeatingCallback<std::unique_ptr<GuestExtensionKeywords>(
        content::WebContents& page)>;

// What runs the command a key press in `page` is bound to, of an extension in
// the page's profile. Null for a key bound to none. Provided by //chrome, which
// owns extensions' keys.
using ExtensionKeysCallback = base::RepeatingCallback<base::OnceClosure(
    content::WebContents& page,
    const input::NativeWebKeyboardEvent& event)>;

// Runs when the person's own key reaches `page`, a browser window's page: not
// a modifier, a repeat, or a chord the shell grabbed. An agent's keys never
// do. Provided by //chrome, whose agent seats lose the window to the person:
// see //chrome/browser/domicile/domicile_agent_input.h.
using PersonKeyedCallback =
    base::RepeatingCallback<void(content::WebContents& page)>;

// Runs when the shell draws `page`, a guest's, unseen or seen again (the
// element's `unseen`): stops drawing its popups, or draws them. Provided by
// //chrome, which hands it to //content: see content::DomicileDrawPopups.
using UnseenChangedCallback =
    base::RepeatingCallback<void(content::WebContents& page, bool unseen)>;

// Prints `guest`'s page through the desktop's print dialog. Provided by
// //chrome, which owns printing: see
// //chrome/browser/domicile/domicile_printing.h.
using PrintCallback =
    base::RepeatingCallback<void(content::WebContents& guest)>;

// Stores `site`'s `setting` for `permission`, and lets the site ask again if
// Chrome stopped it for requests left unanswered.
void StoreSitePermission(content::BrowserContext& context,
                         const GURL& site,
                         mojom::WebViewPermission permission,
                         mojom::WebViewPermissionSetting setting);

// Asks the user, on Domicile's own screen, which files `origin`'s page gets or
// saves to, as `AskForFiles` does the shell. `answered` runs with nothing if
// they cancel or never see it. Asks until what this returns is destroyed.
// Provided by //chrome: see //chrome/browser/domicile/domicile_own_screen.h.
using AskOwnScreenForFilesCallback =
    base::RepeatingCallback<base::ScopedClosureRunner(
        const GURL& origin,
        mojom::WebViewFileChooserMode mode,
        const std::vector<std::string>& accept,
        const std::vector<mojom::WebViewFileTypePtr>& types,
        const std::string& suggested_name,
        const std::string& folder,
        base::OnceCallback<void(const std::optional<std::vector<std::string>>&)>
            answered)>;

// Asks the user `prompt` on Domicile's own screen, as `AskPrompt` does the
// shell. `answered` runs with no if they never see it. Asks until what this
// returns is destroyed. Provided by //chrome, as above.
using AskOwnScreenPromptCallback =
    base::RepeatingCallback<base::ScopedClosureRunner(
        const mojom::WebViewPrompt& prompt,
        base::OnceCallback<void(bool accepted, int choice, std::string text)>
            answered)>;

// Asks the user, on Domicile's own screen, whether `origin`'s page may open
// `url` in its application, as `AskToOpenExternalApp` does the shell.
// `answered` runs with no if they never see it. Asks until what this returns is
// destroyed. Provided by //chrome, as above.
using AskOwnScreenToOpenLinkCallback =
    base::RepeatingCallback<base::ScopedClosureRunner(
        const GURL& url,
        const GURL& origin,
        bool may_remember,
        base::OnceCallback<void(bool open, bool remember)> answered)>;

// Asks the user, on Domicile's own screen, for a user name and password for
// `url`, as `AskToSignIn` does the shell. `answered` runs with no if they never
// see it. Asks until what this returns is destroyed. Provided by //chrome, as
// above.
using AskOwnScreenToSignInCallback =
    base::RepeatingCallback<base::ScopedClosureRunner(
        const GURL& url,
        bool proxy,
        bool secure,
        base::OnceCallback<void(bool sign_in,
                                const std::string& username,
                                const std::string& password)> answered)>;

// Asks the user, on Domicile's own screen, for `origin`'s page, one step of
// signing in with an account, as `AskIdentity` does the shell. `answered` runs
// with kNone if they never see it. Asks until what this returns is destroyed.
// Provided by //chrome, as above.
using AskOwnScreenForIdentityCallback =
    base::RepeatingCallback<base::ScopedClosureRunner(
        const GURL& origin,
        const mojom::WebViewIdentityRequest& request,
        base::OnceCallback<void(mojom::WebViewIdentityAction action,
                                int32_t index)> answered)>;

// A device request on Domicile's own screen.
struct OwnScreenDeviceRequest {
  // Replaces the devices to pick from, as OfferDevices does.
  base::RepeatingCallback<void(const std::vector<mojom::WebViewDevicePtr>&)>
      offer;
  // Asks until this is destroyed.
  base::ScopedClosureRunner asking;
};

// Asks the user, on Domicile's own screen, for a device for `origin`'s page, as
// `AskForDevice` does the shell. `answered` gets at most one. Provided by
// //chrome, as above.
using AskOwnScreenForDeviceCallback =
    base::RepeatingCallback<OwnScreenDeviceRequest(
        const GURL& origin,
        const std::string& title,
        base::OnceCallback<void(const std::optional<std::vector<int32_t>>&)>
            answered)>;

// Answers a guest page's camera and microphone requests. Implemented in
// //chrome (//chrome/browser/domicile/domicile_permissions.h), whose
// MediaCaptureDevicesDispatcher asks through the guest's permission prompt.
//
// //chrome sets it once, with SetMediaAccess, before any guest exists.
class MediaAccess {
 public:
  virtual ~MediaAccess() = default;

  // As WebContentsDelegate::RequestMediaAccessPermission.
  virtual void Request(content::WebContents& contents,
                       const content::MediaStreamRequest& request,
                       content::MediaResponseCallback callback) = 0;

  // As WebContentsDelegate::CheckMediaAccessPermission.
  virtual bool Check(content::RenderFrameHost& frame,
                     const url::Origin& origin,
                     blink::mojom::MediaStreamType type) = 0;

  // What `request`, a page of `contents`'s for a screen or a window, may
  // have, or why nothing. An Electron app's permission request handler says
  // whether, and its display media handler what a getDisplayMedia() shares, as
  // in Electron; the user picks for any other page.
  virtual void MayCaptureScreen(
      content::WebContents& contents,
      const content::MediaStreamRequest& request,
      base::OnceCallback<void(
          base::expected<ScreenGrant, blink::mojom::MediaStreamRequestResult>)>
          answered) = 0;

  // Runs `listed` once the cameras and microphones are listed, at once if
  // they are. Nothing lists them before the first ask, as listing starts an
  // audio service that then stays up.
  virtual void WhenDevicesListed(base::OnceClosure listed) = 0;

  // The cameras and microphones, ranked by `context`'s profile's preference.
  // Complete only once WhenDevicesListed has run.
  virtual mojom::WebViewMediaDevicesPtr ListDevices(
      content::BrowserContext& context) = 0;

  // Ranks device `id` first among `kind`'s for `context`'s profile, or says
  // why not. Finds `id` only once WhenDevicesListed has run.
  virtual base::expected<void, std::string> PreferDevice(
      content::BrowserContext& context,
      mojom::WebViewMediaDeviceKind kind,
      const std::string& id) = 0;
};

// The document a WebViewGuestHost serves, which decides what its <webview>s
// may show.
enum class WebViewEmbedder {
  // The shell: a page of its own, a browser window (`window`) or an
  // extension's action popup (`extensionpopup`).
  kShell,
  // An app module's own document, in its own window: a page of its own only,
  // in the app's storage. The browser windows, the extension tray and the
  // browser profiles are the shell's, as the window manager's controls are
  // (docs/architecture/APP-MODULES.md). A new window its page opens is an
  // ordinary browser window, with no opener and the profile's own storage, as
  // a link a native program opens is.
  kApp,
};

// What a guest's load carries besides its address: an Electron app's loadURL
// options, or what the page that opened a window sends with it.
struct GuestLoadOptions {
  content::Referrer referrer;
  // The page or extension that asked for the load. Unset for the user, whose
  // loads carry even `SameSite=Strict` cookies and reach any extension's page.
  std::optional<url::Origin> initiator_origin;
  // "name: value" lines, separated by "\n".
  std::string extra_headers;
  // The body of a POST; null for a GET.
  scoped_refptr<network::ResourceRequestBody> post_data;
  // Whose origin a data: page has, and what its relative addresses are
  // resolved against. Empty for none, and for any other address.
  GURL base_url_for_data_url;
};

// The page behind a <webview>: an inner WebContents attached as a guest.
//
// Like components/guest_view's GuestViewBase, but without depending on
// //extensions or //components/guest_view.
//
//   BrowserPluginGuestDelegate  makes the inner WebContents a guest, with a
//                               WebContentsViewChildFrame and no platform
//                               window
//   WebContentsDelegate         handles what the page asks of its embedder
//                               (new windows, dialogs, permissions)
//   JavaScriptDialogManager     sends `alert()`, `confirm()` and `prompt()`
//                               to the shell
//   WebContentsObserver         tracks the guest's lifetime; after
//                               attaching, this object is deleted with it
//   content_settings::Observer  reports the page's site permissions when a
//                               setting changes
//   DownloadManager::Observer   lists the page's downloads on the desk
//
// A guest, not a subframe, so the page is a main frame: X-Frame-Options and
// CSP frame-ancestors pass, history works across process changes, and storage
// is first-party. `guard-webview-framing.sh` checks this.
//
// Constraints:
// - There is no guest manager, so `ProfileImpl::GetGuestManager()` returns
//   null. Content code that assumes a guest implies a manager can crash; patch
//   0037 fixes BrowserPluginEmbedder. See
//   `upstream/browser-plugin-embedder-null-guest-manager.md`.
// - Uses AttachInnerWebContents, not AttachGuestPage, which requires
//   features::kGuestViewMPArch (disabled at our pin).
// - No guest SiteInstance unless the element names a `partition`: a guest
//   SiteInstance requires a separate StoragePartition, which would log the
//   user out of every site. Patch 0115 lets WebContentsImpl::CreateNewWindow
//   make a guest's new window without one, through CreateNewGuestWindow.
class WebViewGuest : public mojom::WebViewGuest,
                     public content::BrowserPluginGuestDelegate,
                     public content::WebContentsDelegate,
                     public content::JavaScriptDialogManager,
                     public content::WebContentsObserver,
                     public content_settings::Observer,
                     public content::DownloadManager::Observer,
                     public zoom::ZoomObserver,
                     public mojom::PagePicker,
                     public PageElementPicker::Listener {
 public:
  // Creates a guest for `placeholder`, a child frame of `owner`, and starts
  // attaching it. The attach replaces and destroys `placeholder`; a refused
  // attach destroys the guest.
  //
  // `created` runs once, before the guest is attached or navigated, so tab
  // helpers see the first navigation. `extension_popup`: see
  // extension_popup(). `private_browsing` and `profile` make the page in
  // BrowserWindowHost::ContextFor's context.
  // `partition` gives it storage of its own; see partition(). `embedder` is
  // whose <webview> it is in, and `may` what that document may do.
  static void CreateAndAttach(
      content::RenderFrameHost& owner,
      content::RenderFrameHost& placeholder,
      mojo::PendingReceiver<mojom::WebViewGuest> receiver,
      mojo::PendingRemote<mojom::WebViewGuestClient> client,
      bool extension_popup,
      bool private_browsing,
      const std::string& profile,
      const std::optional<WebViewPartition>& partition,
      WebViewEmbedder embedder,
      MayCallback may,
      const GuestCreatedCallback& created);

  // Makes a browser window's page, owned by BrowserWindowHost's
  // implementation. See components/domicile/mojom/browser_windows.mojom.
  //
  // A guest needs an owner WebContents from creation, so this uses `shell`.
  // A shell reload keeps the same WebContents.
  //
  // - `window_id`: the id a <webview window> uses.
  // - `popup_window`: the chrome.windows popup window whose one tab this is;
  //   empty for a tab of the desk's window. See popup_window().
  // - `private_browsing`, `profile`, `partition`: as in CreateAndAttach.
  // - `created`: runs before the first navigation, as in CreateAndAttach.
  //
  // The caller navigates it with Navigate.
  static std::unique_ptr<WebViewGuest> MakeWindow(
      content::WebContents& shell,
      const std::string& window_id,
      std::optional<int> popup_window,
      bool private_browsing,
      const std::string& profile,
      const std::optional<WebViewPartition>& partition,
      const GuestCreatedCallback& created);

  // Makes the page of browser window `window_id` from content's `params`, for
  // a page's `window.open()`, and returns it for content to hold. See
  // BrowserWindowHost::MakeOpenedWindow.
  //
  // The guest owns itself until AdoptOpenedWindow, so a page content drops
  // unshown, such as one whose opener closed first, takes its guest with it.
  static std::unique_ptr<content::WebContents> MakeOpenedWindow(
      content::WebContents& shell,
      const std::string& window_id,
      const content::WebContents::CreateParams& params,
      const GuestCreatedCallback& created);

  // Takes back a page MakeOpenedWindow made, once content shows it, and
  // returns its guest, which owns it from here as MakeWindow's does.
  static std::unique_ptr<WebViewGuest> AdoptOpenedWindow(
      std::unique_ptr<content::WebContents> contents);

  // Shows this window in `placeholder`, the <webview window> frame under
  // `owner`, and binds the element's pipes to it.
  //
  // Refused (pipes dropped, logged) if another element already shows the
  // window. When the frame goes away, content detaches the page without
  // destroying it, so browser windows survive a shell reload.
  void AttachToElement(content::RenderFrameHost& owner,
                       content::RenderFrameHost& placeholder,
                       mojo::PendingReceiver<mojom::WebViewGuest> receiver,
                       mojo::PendingRemote<mojom::WebViewGuestClient> client,
                       MayCallback may);

  // Shows this window in `placeholder`, a frame of `holder`'s page: an app
  // page's <webview>. What this page needs the user for, the shell shows over
  // `holder`; the app's page gets nothing. False, logged, when an element
  // already shows it.
  bool AttachToPage(WebViewGuest& holder,
                    content::RenderFrameHost& placeholder);

  // The element showing this page, which the shell hears.
  mojom::WebViewGuestClient& element() { return *client_.get(); }

  // Whose question that element shows: this page's, or that of a page one of
  // its <webview>s shows.
  WebViewTurns& turns() { return turns_; }

  // Shows a question in an element. `answered` runs once it is answered.
  using ShowQuestion =
      base::OnceCallback<void(mojom::WebViewGuestClient& element,
                              base::OnceClosure answered)>;

  // Shows `asker`'s `question` in that element, in its turn.
  void AskInTurn(WebViewQuestion question, int asker, ShowQuestion show);

  // `point`, of `view` in this page or in a page this shows, from this page's
  // top left.
  gfx::Point InPage(content::RenderWidgetHostView& view,
                    const gfx::Point& point) const;

  // A page shown in this one started or stopped keeping the screens on.
  void WakeLockInside(bool held);

  // Holds what is asked of this page to what a document may do, as
  // AttachToElement does. For BrowserWindows, whose shell can ask about a
  // window no element shows yet, or that a page before it showed.
  void AskedBy(MayCallback may);

  // Set once by //chrome, before any guest exists. See BrowserWindowHost.
  static void SetBrowserWindowHost(BrowserWindowHost* host);

  // Set once by //chrome, before any guest exists. Runs for Inspect and a
  // menu's kInspect. See InspectCallback.
  static void SetInspect(InspectCallback inspect);

  // Set once by //chrome, before any guest exists. Runs for Print. See
  // PrintCallback.
  static void SetPrint(PrintCallback print);

  // Set once by //chrome, before any guest exists. Runs for a menu's
  // kAddToDictionary. See AddToDictionaryCallback.
  static void SetAddToDictionary(AddToDictionaryCallback add);

  // Set once by //chrome, before any guest exists. Runs for each context menu
  // the shell draws. See ExtensionMenusCallback.
  static void SetExtensionMenus(ExtensionMenusCallback menus);

  // Set once by //chrome, before any guest exists. Runs for each page whose
  // address bar asks for them. See ExtensionKeywordsCallback.
  static void SetExtensionKeywords(ExtensionKeywordsCallback keywords);

  // Set once by //chrome, before any guest exists. Runs for each chord pressed
  // in a page. See ExtensionKeysCallback.
  static void SetExtensionKeys(ExtensionKeysCallback keys);

  // Set once by //chrome, before any guest exists. Runs for each key the
  // person delivers to a browser window's page. See PersonKeyedCallback.
  static void SetPersonKeyed(PersonKeyedCallback keyed);

  // Set once by //chrome, before any guest exists. See UnseenChangedCallback.
  static void SetUnseenChanged(UnseenChangedCallback changed);

  // Set once by //chrome, before any guest exists. Runs for files a page asks
  // for when its shell may not read the user's.
  static void SetAskOwnScreenForFiles(AskOwnScreenForFilesCallback ask);

  // Set once by //chrome, before any guest exists. Runs for a prompt that hands
  // something over when the shell may not answer for the user.
  static void SetAskOwnScreenPrompt(AskOwnScreenPromptCallback ask);

  // Set once by //chrome, before any guest exists. Runs for a device a page
  // asks for when the shell may not answer for the user.
  static void SetAskOwnScreenForDevice(AskOwnScreenForDeviceCallback ask);

  // Set once by //chrome, before any guest exists. Runs for a link that opens
  // an application when the shell may not answer for the user.
  static void SetAskOwnScreenToOpenLink(AskOwnScreenToOpenLinkCallback ask);

  // Set once by //chrome, before any guest exists. Runs for a user name and
  // password when the shell may not answer for the user.
  static void SetAskOwnScreenToSignIn(AskOwnScreenToSignInCallback ask);

  // Set once by //chrome, before any guest exists. Runs for signing in with an
  // account when the shell may not answer for the user.
  static void SetAskOwnScreenForIdentity(AskOwnScreenForIdentityCallback ask);

  // Set once by //chrome, before any guest exists. See MediaAccess.
  static void SetMediaAccess(MediaAccess* access);

  // The id a <webview window> uses for this window. Empty for a shell's own
  // page.
  const std::string& window_id() const { return window_id_; }

  // Pins this window to the app module at `app_host`, the only domicile://
  // address it may then show, and which may bind an app channel in it. Set
  // once, before the first navigation. See
  // docs/architecture/APP-MODULES.md.
  void PinToApp(const std::string& app_host);

  // The app host this window is pinned to, or empty for any other window.
  const std::string& app_host() const { return app_host_; }

  // Tells this window's pages they are in an installed web app's window
  // (`display-mode: standalone`), as Chrome tells an app window's. Set before
  // the first navigation.
  void ShowAsWebApp();

  // This guest's WebContents. Lives as long as the guest.
  content::WebContents& contents() const { return *guest_contents_; }

  // Whether a <webview> shows this browser window's page, or is about to.
  bool IsAttached() const;
  // Whether a <webview> shows this window's page, or would but for the shell's
  // own page being hidden. One that is not rendered does not.
  bool IsShown() const;

  // Gives a new window's page a copy of `source`'s history and takes `step`
  // there, as Chrome's middle-clicked back button does with a cloned tab. In
  // place of the first Navigate. See BrowserWindowHost::OpenHistoryStep.
  void TakeHistoryStep(WebViewGuest& source, HistoryStep step);

  // Gives a new window's page `source`'s back and forward list, as addresses
  // and titles, and loads as `move` says. In place of the first Navigate.
  // Only addresses cross: two profiles share no page state, so the page
  // reloads and form input and POST bodies stay behind. A link drops what
  // was forward of the page, as following it would. See
  // BrowserWindowHost::Reopen.
  void MoveHistoryFrom(WebViewGuest& source, const PageMove& move);

  // Loads the page that waited to go back to its own browser profile, if one
  // does, in this one: its profile went before it could.
  void LoadMovedPageHere();

  // This window's page was replaced, by `MoveHistoryFrom`'s or by an
  // `unloaded` one: tells its <webview>, which asks for the window again, and
  // lets go of it.
  void Replaced(bool unloaded);

  // The browser profile this window's page moves to as the user takes it
  // from `from` to `to`, or nothing; see BrowserWindowHost::ProfileToMoveTo.
  std::optional<std::string> ProfileToMoveTo(const GURL& from, const GURL& to);

  // Asks the host to move this window's page to `profile` as `move` says.
  // Posted by ProfileRouteThrottle, so never under the page's own stack.
  void MoveToProfile(const std::string& profile, const PageMove& move);

  // The storage partition the page was made in, or nothing for its profile's
  // own. A partitioned page has a guest SiteInstance, so its new windows share
  // the partition. In a private page it is always in memory.
  std::optional<WebViewPartition> partition() const;

  WebViewGuest(const WebViewGuest&) = delete;
  WebViewGuest& operator=(const WebViewGuest&) = delete;

  ~WebViewGuest() override;

  // Returns the guest behind `contents`, or null (for example, for the shell's
  // own page).
  static WebViewGuest* FromWebContents(content::WebContents* contents);

  // The guest `contents` is in, walking out of inner pages such as the PDF
  // viewer, or null. `contents` may be null.
  static WebViewGuest* Around(content::WebContents* contents);

  // The app ids of the <app>s that may draw this page too. See OpenPlace.
  std::vector<std::string> PlaceAppIds() const;

  // Asks the shell where to save a download from this page, as a `kSave` file
  // chooser. The shell draws the dialog, not Chrome (see RunFileChooser). A
  // window asks in the page it has now, as in AskWindowToKeep.
  //
  // `chosen` gets an absolute path, or nothing if the shell canceled or never
  // answered. A page that closes itself meanwhile stays until then, and one
  // whose window has closed (LeftItsWindow) has the desktop ask instead.
  void ChooseDownloadPath(
      const base::FilePath& suggested_path,
      base::OnceCallback<void(std::optional<base::FilePath>)> chosen);

  // Asks the shell for files in place of a browser-drawn dialog, such as the
  // PDF viewer's save or showSaveFilePicker(). See
  // //chrome/browser/domicile/domicile_file_dialogs.h.
  //
  // `chosen` gets absolute paths, or nothing if the shell canceled or never
  // answered. Returns the request's number, for WithdrawFiles.
  int ChooseFiles(
      mojom::WebViewFileChooserMode mode,
      const std::vector<std::string>& accept,
      std::vector<mojom::WebViewFileTypePtr> types,
      const base::FilePath& suggested_path,
      base::OnceCallback<void(std::optional<std::vector<base::FilePath>>)>
          chosen);

  // The dialog the shell shows for this page, which it is paused at, or
  // nothing.
  const std::optional<GuestDialogs::Shown>& shown_dialog() const {
    return dialogs_.shown();
  }

  // Runs `opened` each time the shell is asked to show a dialog of this
  // page's.
  base::CallbackListSubscription AddDialogOpenedCallback(
      base::RepeatingClosure opened);

  // Answers the dialog shown_dialog() describes for an agent, as the user's
  // OK or Cancel would, and withdraws it from the shell. Says why not when
  // none is shown.
  base::expected<void, std::string> AnswerDialogForAgent(
      bool accepted,
      const std::u16string& user_input);

  // Takes request `id` off Domicile's own screen: nobody waits for its files.
  // Does nothing if the shell or an agent has it, or a newer one replaced it.
  void WithdrawFiles(int id);

  // An agent's own input, DevTools or its seat's, gave this page a press or a
  // key. Until a person's does, a file request the page makes is the agent's
  // to answer, not the shell's: see AgentFileRequest and
  // docs/architecture/AGENT-SEATS.md. `seat` is the agent's seat ("agent-3"),
  // or nullopt for DevTools sent with none (`domicile devtools` by hand).
  void NoteAgentInput(std::optional<std::string> seat);

  // An agent the user let reach only some windows drives this page, on `site`.
  // Until a person or an agent without that limit drives it, or the shell
  // navigates it, the page can't leave `site` or open a window: see
  // AgentSiteThrottle. After NoteAgentInput, which ends it.
  void KeepAgentOn(url::Origin site);
  // An agent without that limit drives this page now.
  void LetAgentLeave();
  const std::optional<url::Origin>& agent_site() const { return agent_site_; }

  // Goes to `url` for an extension, or for the PDF viewer following a link in
  // its document: unlike Navigate, not as the user. Returns false and goes
  // nowhere if that leaves the site the page's agent is kept on.
  bool NavigateForExtension(const GURL& url);

  // Whether the page may open no window now, at `target_url` or anywhere: its
  // agent is kept on a site, and can neither see a window nor follow where it
  // goes. See KeepAgentOn.
  bool KeepsWindowsShut(const GURL& target_url) const;

  // Whether an agent's input, not a person's, last pressed or keyed in this
  // page. A popup the page opens then is the agent's, and grabs none of the
  // user's input: see content::SetDomicileAgentsPopupTest.
  bool agent_drove_last() const { return agent_drove_last_; }

  // Whether content has said this page's address, even that it has none yet.
  // Until then a window a page opened is listed where it opens.
  bool AddressKnown() const { return address_known_; }

  // Runs `changed` when the address may have changed before the page's first
  // navigation commits, as when its opener writes into it and it stops showing
  // where it is going. A WebContentsObserver hears only of navigations.
  base::CallbackListSubscription OnFirstAddress(base::RepeatingClosure changed);

  // The agent that just gave this page input (NoteAgentInput) is one the user
  // shared only some windows with. Until a person's input, or another
  // agent's, the page goes to no other local file: see
  // AgentLocalFilesThrottle.
  void KeepAgentToFile() { agent_keeps_to_file_ = true; }

  // Whether KeepAgentToFile() holds.
  bool agent_keeps_to_file() const { return agent_keeps_to_file_; }

  // Whether the shell draws this page where nobody sees it (the element's
  // `unseen`). A popup the page opens then is not drawn: see
  // content::SetDomicileUnseenPageTest.
  bool unseen() const { return unseen_; }

  // The agent seat whose input last pressed or keyed in this page, or nullopt
  // when a person's did, or an agent's with no seat named. Its copies and
  // pastes use that seat's clipboard, not the desktop's.
  const std::optional<std::string>& agent_seat_driving() const {
    return agent_seat_driving_;
  }

  // A person's own press or key reached this page: its file requests ask the
  // shell again, and one held for an agent is canceled, since the page may
  // have only one open.
  void NotePersonInput();

  // Cancels the request agent_file_request() describes, if one waits: its
  // agent is gone.
  void DropAgentFileRequest();

  // A file request held for the agent whose input set it off: a chooser,
  // dialog or download's save, as FileChooserRequested would have asked the
  // shell. Nothing when none waits.
  struct AgentFileRequest {
    // The site that asked, such as https://example.com, or empty for none.
    std::string origin;
    mojom::WebViewFileChooserMode mode;
    // As FileChooserRequested's.
    std::vector<std::string> accept;
    std::string suggested_name;
    std::string folder;
  };
  std::optional<AgentFileRequest> agent_file_request() const;

  // Answers the request agent_file_request() describes with `paths`, absolute
  // or home-relative, or cancels it with nothing. Says why not when none
  // waits or the paths do not fit its mode. Checks no file: the caller does,
  // off the UI thread.
  base::expected<void, std::string> AnswerAgentFileRequest(
      std::optional<std::vector<std::string>> paths);

  // Whether the shell showing this page may do what `permission` allows.
  bool ShellMay(wire::Permission permission) const;

  // This page's extension keywords, or null for a shell that may not use
  // extensions.
  GuestExtensionKeywords* ExtensionKeywords();

  // Reading or clicking in the page shown now, as MayCallback asks of it.
  PermissionUse ReadingThePage() const;
  // Whether the shell may read the page and all of its frames.
  bool MayReadEveryFrame() const;

  // Asks the shell to answer a permission prompt for `origin`. See
  // PermissionRequested in the mojom.
  //
  // `answered` gets the shell's answer, or nothing if the shell ignored the
  // request or the element went away.
  using PermissionAnswered =
      base::OnceCallback<void(std::optional<mojom::WebViewPermissionAnswer>)>;
  void AskPermission(const GURL& origin,
                     std::vector<mojom::WebViewPermission> permissions,
                     PermissionAnswered answered);

  // Tells the shell the request AskPermission sent is gone unanswered.
  void WithdrawPermissionRequest();

  // Asks the shell to pick a device for `origin`'s page. See DeviceRequested in
  // the mojom. Asks on Domicile's own screen when the shell may not answer.
  //
  // `answered` gets WebViewDevice ids, or nothing if the shell canceled,
  // ignored the request or the element went away.
  using DeviceAnswered =
      base::OnceCallback<void(const std::optional<std::vector<int32_t>>&)>;
  void AskForDevice(const GURL& origin,
                    const std::string& title,
                    bool multiple,
                    DeviceAnswered answered);

  // Lists the devices the request AskForDevice made offers.
  void OfferDevices(std::vector<mojom::WebViewDevicePtr> devices);

  // Takes back the request AskForDevice made, unanswered.
  void WithdrawDeviceRequest();

  // Asks the shell whether the page may navigate its main frame to `url`. See
  // WillNavigate in the mojom and WillNavigateThrottle.
  //
  // `answered` gets the shell's answer, or true if the shell ignored it or the
  // element went away.
  void AskToNavigate(const GURL& url, base::OnceCallback<void(bool)> answered);

  // Asks the shell whether to open `url` in its scheme's application, or the
  // user on Domicile's own screen when the shell may not answer. See
  // ExternalAppRequested in the mojom and
  // //chrome/browser/domicile/domicile_external_apps.h.
  //
  // `answered` gets whether to open and whether to remember, or false for
  // both if the shell ignored it or the element went away.
  using ExternalAppAnswered =
      base::OnceCallback<void(bool open, bool remember)>;
  void AskToOpenExternalApp(const GURL& url,
                            const std::optional<url::Origin>& origin,
                            bool may_remember,
                            ExternalAppAnswered answered);

  // Closes a browser window whose page never loaded, once its address turned
  // out to be a download or a link for an application. Chrome closes such a
  // tab, but finds none for a guest. An Electron app closes its own windows.
  void CloseIfNothingLoaded();

  // Asks the shell for a user name and password for `url`, the server or
  // proxy that asked, or the user on Domicile's own screen when the shell may
  // not answer. See SignInRequested in the mojom and
  // //chrome/browser/domicile/domicile_sign_in.h.
  //
  // `answered` gets the user name and password, or nullopt for cancel, which
  // is also the answer if the shell ignored it or the element went away.
  // Returns the request's number, for WithdrawSignIn.
  using SignInAnswered = base::OnceCallback<void(
      std::optional<std::pair<std::u16string, std::u16string>>)>;
  int AskToSignIn(const GURL& url,
                  const std::string& realm,
                  bool proxy,
                  bool secure,
                  SignInAnswered answered);

  // Stops asking for request `id`. Does nothing once it was answered or a newer
  // request replaced it.
  void WithdrawSignIn(int id);

  // Asks the shell `prompt`, or the user on Domicile's own screen when it hands
  // something over and the shell may not, once the prompts before it there are
  // answered. See PromptRequested in the mojom and
  // //chrome/browser/domicile/domicile_prompts.h.
  //
  // `answered` gets whether it was accepted, the choice and the text; no if
  // the shell ignored it or the element went away. Returns the prompt's
  // number, for WithdrawPrompt.
  using PromptAnswered =
      base::OnceCallback<void(bool accepted, int choice, std::string text)>;
  int AskPrompt(mojom::WebViewPromptPtr prompt, PromptAnswered answered);

  // Whether one of them waits for its answer, so that another would wait too.
  bool IsAskingPrompt() const { return unanswered_prompts_ != 0; }

  // Stops asking prompt `id`, or never asks it if it still waits. Does nothing
  // once it was answered.
  void WithdrawPrompt(int id);

  // Asks the shell to show `request`, a step of a site's "Sign in with"
  // request. See IdentityRequested in the mojom and
  // components/domicile/browser/identity_dialog.h.
  //
  // `answered` gets the shell's answer: kNone if it ignored the step or the
  // element went away. Returns the step's number, for WithdrawIdentity.
  using IdentityAnswered =
      base::OnceCallback<void(mojom::WebViewIdentityAction action,
                              int32_t index)>;
  int AskIdentity(mojom::WebViewIdentityRequestPtr request,
                  IdentityAnswered answered);

  // Tells the shell to stop showing step `id`. Does nothing once it was
  // answered or a newer step replaced it.
  void WithdrawIdentity(int id);

  // Opens a browser window at `url` in this page's profile and partition, as
  // a window its page opened with no opener, whose load carries `load`. Returns
  // it, or null when there is no shell to own it. `behind` asks the shell to
  // leave the user where they are (mojom::BrowserWindow.opens_behind).
  WebViewGuest* OpenWindowAt(const GURL& url,
                             const GuestLoadOptions& load,
                             bool behind);

  // Binds a picker for `frame`, a frame of this guest's page. See
  // mojom::PagePicker and PopulateChromeFrameBinders.
  void BindPagePicker(content::RenderFrameHost& frame,
                      mojo::PendingReceiver<mojom::PagePicker> receiver);

  base::WeakPtr<WebViewGuest> GetWeakPtr() {
    return weak_factory_.GetWeakPtr();
  }

  // chrome.tabs requests on a tab, and an app launch that reuses an app
  // window, handled as if the page had asked:
  // - Focus: the shell raises windows, so the element fires
  //   `domicile-focus-request`.
  // - Close: the browser closes a browser window; a shell's own page fires
  //   `domicile-close`.
  // See //chrome/browser/domicile/domicile_desk.h.
  void RequestFocus();
  void RequestClose();

  // Opens a browser window at `url` for an extension or DevTools in `context`'s
  // profile, in the profile's own storage: an app's partition is the app's, and
  // no extension's content scripts run there. No page need be open. The config
  // may open its site in another profile (ProfileForNewWindow). Null for a bad
  // address or with no shell. `behind` and `load` are as for OpenWindowAt.
  static WebViewGuest* RequestWindow(
      content::BrowserContext& context,
      const GURL& url,
      bool behind = false,
      const GuestLoadOptions& load = GuestLoadOptions());

  // Whether OpenURLFromTab is making `contents` now. Content tells extensions
  // which page opened it once that returns, after its first load started.
  static bool IsOpeningFromLink(content::WebContents& contents);

  // Destroys the page of a shell's or an app's own <webview>, as its profile
  // is about to go, and tells the element. The page must not outlive the
  // profile, and its element would keep it. Destroys this if attached. A
  // browser window's page is its DeskWindows' to destroy.
  void EndPage();

  // The shell's closeBrowserWindow: closes this browser window once its page
  // agrees. Runs the page's `beforeunload`, which may ask the shell (see
  // RunBeforeUnloadDialog); BeforeUnloadFired closes on its answer. A page
  // with no `beforeunload` handler closes at once. Does nothing while the page's
  // question waits for its answer; an `alert()` does not stop a close.
  void AskToClose();

  // The page's window closed, or shows another page, and this one is about to
  // be destroyed: it has nowhere to ask the user anything.
  void LeftItsWindow();

  // Cancels what this new browser window's page asked and AskOnceShown holds,
  // and holds nothing more: the window is closing, or may never be shown.
  void StopWaitingToBeShown();

  // Runs `pagehide` and `unload` in the page's main frame, and no
  // `beforeunload`, then calls `unloaded`, or calls it once content gives up on
  // the page, after 500 ms, or the page is destroyed. The browser is about to
  // exit: the window stays open and listed.
  void UnloadForExit(base::OnceClosure unloaded);

  // chrome.windows.create for popup window `window_id` of `context`'s desk:
  // opens a browser window as its one tab. `width` and `height` are 0 when the
  // extension set none. Its load carries `load`. False with no shell.
  static bool RequestPopupWindow(content::BrowserContext& context,
                                 int window_id,
                                 const GURL& url,
                                 int width,
                                 int height,
                                 const GuestLoadOptions& load);

  // The chrome.windows.create popup window this guest is the tab of, if any.
  std::optional<int> popup_window() const { return popup_window_; }

  // Whether the element has the `extensionpopup` attribute, making this an
  // extension action popup instead of a tab. Always false for a browser
  // window. See //chrome/browser/domicile/domicile_tab_helpers.h.
  bool extension_popup() const { return extension_popup_; }

  // The login form AskForLogin shows, once it has been asked for one.
  const std::optional<LoginPage>& login_page() const { return login_page_; }

  // Runs `focused` when the element takes focus, which makes this guest the
  // active tab.
  base::CallbackListSubscription AddFocusedCallback(
      base::RepeatingClosure focused);

  // Keeps this page at its full frame rate under Energy Saver, even unfocused.
  // An Electron window's, which is an app rather than a page. See
  // unfocused_web_views.h.
  void KeepFullFrameRate();

  // A new window the page asked for, as an embedder that decides on its
  // page's new windows hears of it: window.open's target and features, how
  // it asked, and the page that asked.
  struct WindowRequest {
    GURL url;
    std::string frame_name;
    ui::mojom::WindowOpenDisposition disposition =
        ui::mojom::WindowOpenDisposition::kNewForegroundTab;
    std::optional<int> x;
    std::optional<int> y;
    std::optional<int> width;
    std::optional<int> height;
    bool popup = false;
    GURL referrer;
  };
  // Runs with each window the page asks for and the window itself, `held`,
  // when its opener keeps a handle on it, or null when it doesn't (noopener,
  // a middle click). `opening` opens it, or destroys `held`, as it decides;
  // nothing else opens it. An Electron window's, whose app decides with
  // setWindowOpenHandler.
  using WindowOpening =
      base::RepeatingCallback<void(WindowRequest request,
                                   std::unique_ptr<content::WebContents> held)>;
  void DecideWindowsWith(WindowOpening opening);

  // Runs with each context menu the page asks for, and where the click was in
  // the page's CSS pixels, instead of asking the shell to draw one. An
  // Electron window's, whose app draws its own or none, as on Electron.
  using ContextMenuTaking =
      base::RepeatingCallback<void(const content::ContextMenuParams& params,
                                   const gfx::Point& in_page)>;
  void TakeContextMenusWith(ContextMenuTaking taking);

  // Runs with each navigation the page starts itself and each server redirect
  // (`redirect`), which wait until `answered` says whether they go on, before
  // the shell is asked. An Electron window's, whose app decides with
  // will-navigate, will-frame-navigate and will-redirect. See
  // AppNavigationThrottle.
  using NavigationDeciding = base::RepeatingCallback<void(
      content::NavigationHandle& navigation,
      bool redirect,
      base::OnceCallback<void(bool proceed)> answered)>;
  void DecideNavigationsWith(NavigationDeciding deciding);
  // Null when the page's navigations are the shell's alone.
  const NavigationDeciding& navigation_deciding() const {
    return navigation_deciding_;
  }

  // Runs when the page's `beforeunload` asks to stay, instead of asking the
  // shell: `answered` says whether the page leaves anyway. An Electron
  // window's, whose app decides with will-prevent-unload and shows no
  // dialog, as on Electron.
  using UnloadDeciding = base::RepeatingCallback<void(
      base::OnceCallback<void(bool unload)> answered)>;
  void DecideUnloadsWith(UnloadDeciding deciding);

  // Runs with the size of the page's box, in DIPs, as it changes while the
  // page has no renderer. See mojom::WebViewGuest.ResizedWithoutRenderer. An
  // Electron window's, whose app hears its size whatever its page does.
  using SizeHearing = base::RepeatingCallback<void(const gfx::Size& size)>;
  void HearSizesWith(SizeHearing hearing);

  // Navigate, with what `options` say. A blocked address loads with none.
  void NavigateWith(const GURL& url, const GuestLoadOptions& options);

  // One entry of a page's restored history. `state` is what the page left in
  // it: text typed into its fields, history.state and its scroll. Only the
  // browser's own entries have one, in memory and restored to the browser
  // context they came from: an app that gives its window a history gives none.
  struct HistoryEntry {
    HistoryEntry(GURL url,
                 std::u16string title,
                 std::optional<blink::PageState> state = std::nullopt);
    HistoryEntry(const HistoryEntry&);
    HistoryEntry(HistoryEntry&&);
    HistoryEntry& operator=(const HistoryEntry&);
    HistoryEntry& operator=(HistoryEntry&&);
    ~HistoryEntry();

    GURL url;
    std::u16string title;
    std::optional<blink::PageState> state;
  };
  // Gives the page `entries`, oldest first, and loads entry `index`, in place
  // of the first Navigate: a closed window's, or an Electron window's
  // navigationHistory.restore.
  // Each address Navigate would not show is blocked, as Navigate blocks it.
  void RestoreHistory(const std::vector<HistoryEntry>& entries, int index);

  // An Electron app's page, which hears what its webContents reports and
  // decides what the app may: //chrome/browser/domicile's ElectronPageEvents.
  class AppPage {
   public:
    virtual ~AppPage() = default;
    // update-target-url, each change of the link under the pointer.
    virtual void TargetUrlChanged(const GURL& url) = 0;
    // zoom-changed: a Ctrl+wheel the page did not handle. The app zooms, if
    // anyone does, as on Electron.
    virtual void ZoomAsked(bool zoom_in) = 0;
    // preferred-size-changed, in preferred size mode.
    virtual void PreferredSizeChanged(const gfx::Size& size) = 0;
    // content-bounds-updated: the page asked to move or resize its window.
    virtual void ContentsBoundsAsked(const gfx::Rect& bounds) = 0;
    // cursor-changed, over `widget`.
    virtual void CursorChanged(content::RenderWidgetHost* widget,
                               const ui::Cursor& cursor) = 0;
    // Whether `widget` holds `event` for before-input-event, until the page
    // releases it with RenderWidgetHost::DomicileReleaseHeldKeyboardEvent.
    virtual bool HoldsKeyboardEvent(
        content::RenderWidgetHost* widget,
        const input::NativeWebKeyboardEvent& event) = 0;
    // setIgnoreMenuShortcuts: the shell hears none of the page's unhandled
    // keys, so no menu accelerator (and no other binding) answers them.
    virtual bool IgnoresMenuShortcuts() const = 0;
  };
  // Reports to `page`, an Electron window's, as well as to the element.
  void ReportToApp(base::WeakPtr<AppPage> page);
  // Whether an Electron app's page: one that reports to its app.
  bool is_app_page() const { return static_cast<bool>(app_page_); }

  // Runs with the number of the window a desktop getUserMedia() names by its
  // source id, "window:<number>:0", and gives the browser window it captures
  // without the desktop's picker: its id, or nothing to ask the picker. An
  // Electron window's, whose app names its own windows so
  // (win.getMediaSourceId).
  using WindowSourceFinding =
      base::RepeatingCallback<std::optional<std::string>(int window)>;
  void FindWindowSourcesWith(WindowSourceFinding finding);

  // The page's zoom factor, for chrome.tabs. In manual mode, the factor the
  // page's own code zooms to, with the page itself at the default zoom.
  double GetZoomFactor() const;
  // Zooms to `factor`, already within blink's range (see DeskZoomFactor in
  // //components/domicile:desk_tabs), and reports it like SetZoom. False in
  // disabled mode, which zooms nothing.
  bool ZoomTo(double factor);

  // The page's zoom mode, which chrome.tabs.setZoomSettings sets. Chrome's
  // ZoomController keeps it, and drops manual and per-tab modes when the page
  // navigates away.
  zoom::ZoomController::ZoomMode GetZoomMode() const;
  void SetZoomMode(zoom::ZoomController::ZoomMode mode);

  // Runs `changed` on each zoom change, for tabs.onZoomChange.
  using ZoomChangedCallback =
      base::RepeatingCallback<void(double old_factor, double new_factor)>;
  base::CallbackListSubscription AddZoomChangedCallback(
      ZoomChangedCallback changed);

  // mojom::WebViewGuest:
  void Navigate(const GURL& url) override;
  void Focused() override;
  void SetUnseen(bool unseen) override;
  void ResizedWithoutRenderer(const gfx::Size& size) override;

  // History controls for the address bar. The element's own `History` belongs
  // to the swapped-out placeholder frame, so these act on the guest's
  // NavigationController instead.
  void GoBack() override;
  void GoForward() override;
  void GoBackInNewWindow() override;
  void GoForwardInNewWindow() override;
  void ListHistory(ListHistoryCallback callback) override;
  void GoToHistoryEntry(int32_t id) override;
  void GoToHistoryEntryInNewWindow(int32_t id) override;
  void Stop() override;
  void Reload() override;
  void ReloadIgnoringCache() override;
  void SetZoom(double factor) override;

  // Find in page on the guest's WebContents, so every guest frame is searched
  // and replies arrive at DidReceiveFindReply.
  void Find(const std::string& text, bool forward) override;
  void StopFinding(bool keep_selection) override;

  // The shell's context menu choices. Each acts on the newest menu's frame and
  // click. See HandleContextMenu.
  void RunContextMenuAction(int32_t menu,
                            mojom::WebViewContextMenuAction action) override;
  void ReplaceMisspelling(int32_t menu, const std::string& word) override;
  void RunContextMenuExtensionItem(int32_t menu, int32_t item) override;
  void ListExtensionKeywords(ListExtensionKeywordsCallback callback) override;
  void SuggestFromExtension(const std::string& id,
                            const std::string& text,
                            SuggestFromExtensionCallback callback) override;
  void EnterToExtension(const std::string& id,
                        const std::string& text) override;
  void StopTypingToExtension() override;
  void Inspect() override;
  void Print() override;
  void SavePage() override;

  // Clears the link under the pointer. PreHandleMouseEvent reports it again
  // when the pointer is back over the page.
  void PointerLeft() override;

  // Leaves page fullscreen through content, which calls
  // ExitFullscreenModeForTab.
  void ExitPageFullscreen() override;
  void SetSiteMuted(bool muted) override;
  void ProceedPastWarning() override;

  // mojom::PagePicker: asks the shell with PickerRequested, with the anchor
  // moved into the element's coordinates.
  void Pick(mojom::WebViewPickerPtr picker, PickCallback callback) override;

  // Stores the setting through the profile's HostContentSettingsMap, as
  // Chrome's page info does. The change reaches the shell through
  // OnContentSettingChanged.
  void SetSitePermission(mojom::WebViewPermission permission,
                         mojom::WebViewPermissionSetting setting) override;

  // Through PagePrivacy (page_privacy.h): the site's in its profile's prefs,
  // the window's on the guest's WebContents. Either reaches the shell through
  // ReportSitePrivacy.
  void SetAdBlockingForSite(
      std::optional<mojom::WebViewAdBlocking> mode) override;
  void SetAdBlockingForWindow(
      std::optional<mojom::WebViewAdBlocking> mode) override;
  void SetProtectionForSite(mojom::WebViewProtection protection,
                            std::optional<bool> on) override;
  void SetProtectionForWindow(mojom::WebViewProtection protection,
                              std::optional<bool> on) override;
  void OpenBlockedPopup(int32_t id) override;

  // Kept in the profile's prefs (site_privacy.h). CosmeticFiltering
  // (domicile_ad_blocking.cc) hears the change and hides or shows them in the
  // site's open pages.
  void HideElement(const std::string& selector,
                   const std::string& name) override;
  void ShowElement(const std::string& selector) override;

  // The profile's camera and microphone preference, through MediaAccess.
  void ListMediaDevices(ListMediaDevicesCallback callback) override;
  void SetMediaDevice(mojom::WebViewMediaDeviceKind kind,
                      const std::string& id,
                      SetMediaDeviceCallback callback) override;

  // Counts in the primary main frame, as ReadDescription reads.
  void CountMatches(const std::string& selector,
                    CountMatchesCallback callback) override;
  // Asks the primary main frame's PageMatchesAgent, which answers once the
  // page changes the count.
  void NextMatchCount(const std::string& selector,
                      int32_t count,
                      NextMatchCountCallback callback) override;
  // Clicks in the primary main frame, as CountMatches counts.
  void ClickMatch(const std::string& selector,
                  ClickMatchCallback callback) override;
  // Read in the primary main frame. See page_element_picker.h.
  void ElementAt(const gfx::PointF& at, ElementAtCallback callback) override;
  void ElementFor(int32_t ref, ElementForCallback callback) override;
  void StartPicking() override;
  void StopPicking() override;
  void Outline(const std::vector<int32_t>& refs,
               const std::string& selector) override;
  void OpenPlace(const base::UnguessableToken& id) override;
  void ScrollPlace(const base::UnguessableToken& id,
                   const gfx::Vector2dF& by) override;
  void SwapPlace(const base::UnguessableToken& id) override;
  void ClosePlace(const base::UnguessableToken& id) override;

  // PageElementPicker::Listener:
  void PickHoverChanged(mojom::PointedElementPtr element,
                        base::OnceClosure heard) override;
  void Picked(mojom::PointedElementPtr element) override;
  void OutlinesChanged(mojom::PageOutlinesPtr outlines,
                       base::OnceClosure heard) override;

  // Through PageLoginAgent. Looks in LoginFrame, and fills only the document it
  // last looked in. Looking in another answers an older ask that is still
  // waiting with nothing.
  void FindLogin(FindLoginCallback callback) override;
  void FillLogin(const std::optional<std::string>& username,
                 const std::optional<std::string>& password,
                 FillLoginCallback callback) override;
  // Loads the form, which LoginPageInterceptor serves, and asks its
  // PageLoginAgent once it is parsed (DOMContentLoaded).
  void AskForLogin(mojom::WebViewLoginRequestPtr request,
                   AskForLoginCallback callback) override;

  // content::BrowserPluginGuestDelegate:
  content::WebContents* GetOwnerWebContents() override;
  content::RenderFrameHost* GetProspectiveOuterDocument() override;
  base::WeakPtr<content::BrowserPluginGuestDelegate> GetGuestDelegateWeakPtr()
      override;
  // Makes the page's new window as a browser window. See MakeOpenedWindow.
  std::unique_ptr<content::WebContents> CreateNewGuestWindow(
      const content::WebContents::CreateParams& create_params) override;
  // Takes the page's noopener window when DecideWindowsWith says who decides,
  // or when it may open none (KeepsWindowsShut).
  bool TakeNoopenerWindow(const GURL& target_url,
                          const std::string& frame_name,
                          ui::mojom::WindowOpenDisposition disposition,
                          const blink::mojom::WindowFeatures& features,
                          const GURL& referrer) override;

  // content::WebContentsDelegate:
  //
  // A login form of Domicile's own is at a site's address, whose service
  // worker would otherwise answer for it.
  bool DisallowsServiceWorkerControl() override;

  // Catches desktop chords while a guest has focus. Keys in a focused guest
  // never reach the shell's document or the compositor, so this is the only
  // place to match claimed chords (`guard-webview-keyboard.sh` checks this).
  // A match is swallowed and sent down the control channel. Modifier state is
  // always sent, since the shell needs it (e.g. Alt to drag a window).
  //
  // An extension's key runs its command, and never goes to the page. Other
  // unclaimed chords the page ignores arrive later at
  // HandleKeyboardEvent.
  content::KeyboardEventProcessingResult PreHandleKeyboardEvent(
      content::WebContents* source,
      const input::NativeWebKeyboardEvent& event) override;

  // Forwards chords and function keys the page did not preventDefault to the
  // shell, matching Chrome's order (site first, browser second), and modifiers
  // let go of. Other keys are not sent; see UnhandledKeyDown and
  // UnhandledModifierUp in components/domicile/mojom/web_view_guest.mojom.
  // Returns false because the shell handles the key asynchronously.
  bool HandleKeyboardEvent(content::WebContents* source,
                           const input::NativeWebKeyboardEvent& event) override;

  // Ctrl+wheel the page did not handle. Reported, not applied; see
  // ZoomRequested in the mojom.
  void ContentsZoomChange(bool zoom_in) override;

  // Sends the context menu to the element as ContextMenuRequested so the
  // shell draws it instead of Chrome. The page's own `contextmenu` event has
  // already fired.
  //
  // Converts the click from root view (shell) coordinates to the guest's main
  // frame view, which is the element's box.
  bool HandleContextMenu(content::RenderFrameHost& render_frame_host,
                         const content::ContextMenuParams& params) override;

  // Reports back/forward availability to the renderer, as Chrome's own
  // buttons do. Every history mutation arrives here, and so does a change to
  // the page's crashed status.
  //
  // The flags are ignored: they only mean "some UI is stale". Each Report*
  // compares against the last report instead.
  void NavigationStateChanged(content::WebContents* source,
                              content::InvalidateTypes changed_flags) override;

  // Reports loading state, as Chrome's throbber does. Used instead of
  // WebContentsObserver::DidStartLoading because `should_show_loading_ui` is
  // false for same-document navigations. Combined with IsLoading().
  void LoadingStateChanged(content::WebContents* source,
                           bool should_show_loading_ui) override;

  // Reports the link under the pointer, as Chrome's status bubble shows it.
  // See TargetUrlChanged in the mojom.
  void UpdateTargetURL(content::WebContents* source, const GURL& url) override;

  // Reports the renderer's last link again when the pointer is back over the
  // page after PointerLeft, or clears it on a MouseLeave. The renderer reports
  // no link on leaving, and only changes after: Chrome clears its bubble when
  // its view sees the mouse exit, and a guest has no view of its own.
  bool PreHandleMouseEvent(content::WebContents* source,
                           const blink::WebMouseEvent& event) override;

  // Notes the widget under the pointer, whose coordinates PreHandleMouseEvent
  // reads, and hides the tooltip when it changes, as Chrome's CursorManager
  // does.
  void DomicileMouseEventTo(content::WebContents* source,
                            content::RenderWidgetHost* widget) override;

  // Reports the page's tooltip to the shell, which draws it; Chrome draws
  // none. See TooltipChanged in the mojom. `widget` is the page's or a frame's
  // in another process. Only the widget under the pointer's counts, as in
  // Chrome: entering a frame, its parent reports the frame element's title.
  bool DomicileTooltip(content::WebContents* source,
                       content::RenderWidgetHost* widget,
                       const std::u16string& text) override;

  // An Electron app's page hears these; see AppPage. A browser's page
  // holds no key, and its cursor is its view's alone.
  bool DomicileHoldKeyboardEvent(
      content::WebContents* source,
      content::RenderWidgetHost* widget,
      const input::NativeWebKeyboardEvent& event) override;
  void DomicileCursorChanged(content::WebContents* source,
                             content::RenderWidgetHost* widget,
                             const ui::Cursor& cursor) override;
  void UpdatePreferredSize(content::WebContents* source,
                           const gfx::Size& pref_size) override;
  void SetContentsBounds(content::WebContents* source,
                         const gfx::Rect& bounds) override;

  // Asks the shell whether to send the page's form again. See kResendForm in
  // the mojom. Content's default does nothing, so the reload never happens. A
  // second reload's question takes the first one's place.
  bool ShowRepostFormWarningDialog(content::WebContents* source) override;

  // Asks the shell whether to end a page that stopped responding, and
  // withdraws it when the page responds again. See kUnresponsive in the mojom.
  void RendererUnresponsive(
      content::WebContents* source,
      content::RenderWidgetHost* render_widget_host,
      base::RepeatingClosure hang_monitor_restarter) override;
  void RendererResponsive(
      content::WebContents* source,
      content::RenderWidgetHost* render_widget_host) override;
  void WithdrawUnresponsivePrompt();

  // Returns this, so the page's dialogs reach the shell. Content's default
  // has none, which dismisses each dialog at once.
  content::JavaScriptDialogManager* GetJavaScriptDialogManager(
      content::WebContents* source) override;

  // content::JavaScriptDialogManager:
  //
  // Sends the dialog to the element as DialogRequested. One at a time; see
  // GuestDialogs.
  void RunJavaScriptDialog(content::WebContents* web_contents,
                           content::RenderFrameHost* render_frame_host,
                           content::JavaScriptDialogType dialog_type,
                           const std::u16string& message_text,
                           const std::u16string& default_prompt_text,
                           DialogClosedCallback callback,
                           bool* did_suppress_message) override;
  // Sends a `beforeunload` that asks to stay to the element as a
  // DialogRequested of type kBeforeunload; accepting leaves. One at a time
  // with the others: one asked while a dialog is open leaves, as content does
  // with no dialog manager.
  void RunBeforeUnloadDialog(content::WebContents* web_contents,
                             content::RenderFrameHost* render_frame_host,
                             bool is_reload,
                             DialogClosedCallback callback) override;
  // Answers the open dialog with Cancel and sends DialogWithdrawn. Content
  // calls it on navigation and when the page closes.
  void CancelDialogs(content::WebContents* web_contents,
                     bool reset_state) override;

  // Lets content make a page's new window (target="_blank", window.open, ...)
  // through CreateNewGuestWindow, so the page keeps its opener, its handle,
  // the target name and a form's POST body.
  bool IsWebContentsCreationOverridden(
      content::RenderFrameHost* opener,
      content::SiteInstance* source_site_instance,
      content::mojom::WindowContainerType window_container_type,
      const GURL& opener_url,
      const std::string& frame_name,
      const GURL& target_url) override;
  // Unused: IsWebContentsCreationOverridden is false.
  content::WebContents* CreateCustomWebContents(
      content::RenderFrameHost* opener,
      content::SiteInstance* source_site_instance,
      bool is_new_browsing_instance,
      const GURL& opener_url,
      const std::string& frame_name,
      const GURL& target_url,
      ui::mojom::WindowOpenDisposition disposition,
      const blink::mojom::WindowFeatures& window_features,
      const content::StoragePartitionConfig& partition_config,
      content::SessionStorageNamespaceHandle* session_storage_namespace)
      override;

  // Shows a new window CreateNewGuestWindow made as a browser window. Content
  // calls it when the page shows the window, or at once for one without an
  // opener, and then navigates it.
  content::WebContents* AddNewContents(
      content::WebContents* source,
      std::unique_ptr<content::WebContents> new_contents,
      const GURL& target_url,
      ui::mojom::WindowOpenDisposition disposition,
      const blink::mojom::WindowFeatures& window_features,
      bool user_gesture,
      bool* was_blocked) override;

  // Performs navigations the renderer hands to the browser: a cross-site
  // subframe's `target="_top"` link, a middle or Ctrl click, or a window.open
  // naming an existing context. Content's default ignores them, which breaks
  // sign-in flows.
  //
  // A current-tab disposition navigates this guest. Anything asking for a new
  // window opens a browser window at the address with no opener, as Chrome
  // opens a middle-clicked link (ReportNewWindow). Either sends the referrer,
  // the initiator and a form's body.
  content::WebContents* OpenURLFromTab(
      content::WebContents* source,
      const content::OpenURLParams& params,
      base::OnceCallback<void(content::NavigationHandle&)>
          navigation_handle_callback) override;

  // Sends file chooser requests to the element as FileChooserRequested so the
  // shell draws the picker. Chrome's FileSelectHelper would open a portal
  // dialog the shell cannot place, and content's default cancels.
  //
  // FileChooserImpl grants the renderer access to the chosen paths. A folder
  // upload is expanded here, because the page wants the files inside it.
  void RunFileChooser(content::RenderFrameHost* render_frame_host,
                      scoped_refptr<content::FileSelectListener> listener,
                      const blink::mojom::FileChooserParams& params) override;

  // Lists the files under a folder dropped on a `webkitdirectory` input, as a
  // folder upload of it. Content's default refuses. Content has checked the
  // page may read `path`, which the drop granted.
  void EnumerateDirectory(content::WebContents* web_contents,
                          scoped_refptr<content::FileSelectListener> listener,
                          const base::FilePath& path) override;

  // Closes the window when the page agreed to AskToClose. A page that stayed
  // keeps its window, and a beforeunload AskToClose did not start, such as a
  // discard's, closes nothing. WebContentsObserver's one-argument
  // BeforeUnloadFired stays visible beside it.
  using content::WebContentsObserver::BeforeUnloadFired;
  void BeforeUnloadFired(content::WebContents* tab,
                         bool proceed,
                         bool* proceed_to_fire_unload) override;

  // Handles window.close(); content's default does nothing, which leaves
  // extension popups open. A browser window closes here. A shell's own page
  // fires `domicile-close` instead, because the outer WebContents owns it and
  // the shell must remove the element. See CloseRequested in the mojom.
  void CloseContents(content::WebContents* source) override;

  // Camera and microphone requests go through MediaAccess, so they ask the
  // shell like any other permission. getDisplayMedia, with or without
  // `preferCurrentTab`, asks the desktop's ScreenCast portal, in a picker the
  // shell draws, and is answered once the user picks or cancels (see
  // ScreenChoice). Chrome's own screen picker is a dialog the shell cannot
  // place. An Electron app's permission request handler is asked first. Other
  // capture, such as an extension's `chrome.tabCapture`, is refused as
  // content's default does.
  void RequestMediaAccessPermission(
      content::WebContents* web_contents,
      const content::MediaStreamRequest& request,
      content::MediaResponseCallback callback) override;
  bool CheckMediaAccessPermission(content::RenderFrameHost* render_frame_host,
                                  const url::Origin& security_origin,
                                  blink::mojom::MediaStreamType type) override;

  // Page fullscreen (`requestFullscreen()`, a video's fullscreen button).
  // Content's default refuses it, so the page waits forever.
  //
  // The page goes fullscreen within the element's box at once, and the
  // element hears PageFullscreenChanged so the shell can grow it. As in
  // //extensions' WebViewGuest, but with no permission prompt: the page needs
  // a user gesture, as in Chrome, and the shell can leave with
  // ExitPageFullscreen.
  //
  // Only the guest with the shell's focus may: content CHECKs that the page
  // is in the focused WebContents, and every browser window shares the
  // shell's one focused frame tree. An agent's click activates a page but
  // does not move that focus.
  bool CanEnterFullscreenModeForTab(
      content::RenderFrameHost* requesting_frame) override;
  void EnterFullscreenModeForTab(
      content::RenderFrameHost* requesting_frame,
      const blink::mojom::FullscreenOptions& options) override;
  void ExitFullscreenModeForTab(content::WebContents* web_contents) override;
  bool IsFullscreenForTabOrPending(
      const content::WebContents* web_contents) override;
  blink::mojom::DisplayMode GetDisplayMode(
      const content::WebContents* web_contents) override;

  // The page's first screen wake lock went on or its last went off. Patch
  // 0158 counts them in content's WakeLockServiceImpl; the element hears
  // WakeLockChanged.
  void ScreenWakeLockChanged(content::WebContents* source, bool held) override;

  // Handles `window.focus()` or `client.focus()` (e.g. after a notification
  // click) by asking the shell, which decides window order. Picture-in-
  // picture's "back to page" asks the same way.
  void ActivateContents(content::WebContents* contents) override;

  // A video entering picture-in-picture. Content's default refuses it; here
  // the shell draws its window (chrome/browser/domicile/
  // domicile_picture_in_picture.h), so every page may.
  content::PictureInPictureResult EnterPictureInPicture(
      content::WebContents* web_contents) override;

  // Sizes an extension popup's page from its content, as Chrome's
  // ExtensionViewViews does: Blink's auto-resize, between Chrome's popup
  // bounds. Per widget, so each new page's is turned on. Nothing for a tab.
  void EnableAutoResize();

  // Reports the size the popup's page sized itself to. See ContentSizeChanged
  // in the mojom.
  void ResizeDueToAutoResize(content::WebContents* web_contents,
                             const gfx::Size& new_size) override;

  // content::WebContentsObserver:
  void WebContentsDestroyed() override;

  // Keeps which frame of the page asked for the window content just made, for
  // AddNewContents to load its address in another.
  void DidOpenRequestedURL(content::WebContents* new_contents,
                           content::RenderFrameHost* source_render_frame_host,
                           const GURL& url,
                           const content::Referrer& referrer,
                           ui::mojom::WindowOpenDisposition disposition,
                           ui::PageTransition transition,
                           bool started_from_context_menu,
                           bool renderer_initiated) override;

  // Keeps the files an app's own page drags, for the page or native window
  // they are dropped on. See dragged_files.h.
  void DidStartDrag(content::RenderFrameHost* source,
                    const content::DropData& data) override;

  // Reports load progress. See LoadProgressChanged in the mojom.
  void LoadProgressChanged(double progress) override;

  // Reports Find results. Replies to a stopped or replaced search are dropped,
  // as in Chrome's FindTabHelper.
  void DidReceiveFindReply(int request_id,
                           int number_of_matches,
                           const gfx::Rect& selection_rect,
                           int active_match_ordinal,
                           bool final_update) override;

  // Reports security state changes, as Chrome's SecurityStateTabHelper does.
  // Fires without a navigation too, e.g. for a later subresource cert error.
  //
  // Both this and NavigationStateChanged call ReportPage, which deduplicates.
  void DidChangeVisibleSecurityState() override;

  // Reports the best of the page's icons to the element. See FaviconChanged
  // in the mojom.
  void DidUpdateFaviconURL(
      content::RenderFrameHost* render_frame_host,
      const std::vector<blink::mojom::FaviconURLPtr>& candidates,
      blink::mojom::FaviconUpdateReason reason) override;

  // Withdraws the unresponsive prompt when the frame's widget is the one it
  // asks about.
  void RenderFrameDeleted(content::RenderFrameHost* render_frame_host) override;

  // Reads the page's description once its head is parsed. See
  // DescriptionChanged in the mojom.
  void DOMContentLoaded(content::RenderFrameHost* render_frame_host) override;
  void DidStopLoading() override;
  void PrimaryMainFrameRenderProcessGone(
      base::TerminationStatus status) override;

  // Reads the page's description again: a single-page app changes it with the
  // title.
  void TitleWasSetForMainFrame(
      content::RenderFrameHost* render_frame_host) override;

  // On a new page: tells the element, clears the previous favicon and
  // description (a page without them reports nothing), withdraws the
  // unresponsive prompt, which was about the last page, ends any find as
  // Chrome does, sizes an extension popup's new page from its content, and
  // reports the new site's permissions.
  void PrimaryPageChanged(content::Page& page) override;
  void OnAudioStateChanged(bool audible) override;
  void DidUpdateAudioMutingState(bool muted) override;

  void DidStartNavigation(
      content::NavigationHandle* navigation_handle) override;
  // Reports a failed load of the page, or a load after one, to the element.
  // See PageFailureChanged in the mojom.
  void DidFinishNavigation(
      content::NavigationHandle* navigation_handle) override;

  // content_settings::Observer:
  //
  // Any setting of a reported type may change the page's site's, so this
  // reports again; ReportSitePermissions skips an unchanged list.
  void OnContentSettingChanged(
      const ContentSettingsPattern& primary_pattern,
      const ContentSettingsPattern& secondary_pattern,
      ContentSettingsTypeSet content_type_set) override;

  // content::DownloadManager::Observer:
  //
  // Lists each download this page starts on the desk. See DeskDownloads.
  void OnDownloadCreated(content::DownloadManager* manager,
                         download::DownloadItem* item) override;

  // Tells the shell of the Escape `widget` of this extension's popup is about to
  // get if nothing answers it, as when the page hangs.
  void WatchEscape(content::RenderWidgetHost& widget);
  // Tells the shell of an Escape the popup's page did not use.
  void EscapeUnhandled();

  // Asks whether to keep this page's download `item`, which came unencrypted.
  // What it returns takes the question back.
  base::ScopedClosureRunner AskToKeep(const download::DownloadItem& item,
                                      base::OnceCallback<void(bool)> answered);
  // AskToKeep in the page browser window `window` has now, which a move to
  // another browser profile may have made since `item` started.
  static base::ScopedClosureRunner AskWindowToKeep(
      const std::string& window,
      const download::DownloadItem& item,
      base::OnceCallback<void(bool)> answered);
  void ManagerGoingDown(content::DownloadManager* manager) override;

  // zoom::ZoomObserver:
  //
  // Reports each zoom change; ReportZoom skips an unchanged factor.
  void OnZoomChanged(
      const zoom::ZoomController::ZoomChangedEventData& data) override;
  void OnZoomControllerDestroyed(
      zoom::ZoomController* zoom_controller) override;

 private:
  WebViewGuest(content::RenderFrameHost& owner,
               mojo::PendingReceiver<mojom::WebViewGuest> receiver,
               mojo::PendingRemote<mojom::WebViewGuestClient> client,
               bool extension_popup);
  WebViewGuest(content::WebContents& shell,
               const std::string& window_id,
               std::optional<int> popup_window);

  // Whether `menu` is the newest context menu, which an action acts on. Reports
  // a bad message for an id the element was never sent.
  bool IsNewestContextMenu(int32_t menu);

  // The guest the <webview>'s document is in: an app's window, for a page in
  // the app's own <webview>. Null for a <webview> in the shell's page.
  const WebViewGuest* OwnerGuest() const;

  // The document of the shell's that draws this page: the owner's, or, for a
  // page in an app module's <webview>, the one that draws the app's window.
  // An app's document has no control channel, so the desktop's chords
  // pressed in its <webview> go to the shell's page. See
  // PreHandleKeyboardEvent.
  content::GlobalRenderFrameHostId ShellPageFrame() const;

  // Asks for the files of `origin`'s page's own chooser, `mode` as blink names
  // it, for `listener`, which is always answered. The picker starts in `folder`.
  void AskForPageFiles(const url::Origin& origin,
                       scoped_refptr<content::FileSelectListener> listener,
                       blink::mojom::FileChooserParams::Mode mode,
                       std::vector<std::string> accept,
                       std::string suggested_name,
                       const base::FilePath& folder);

  // Has the profile's next picker start in `folder`.
  void RememberPickedFolder(const base::FilePath& folder);

  // Asks for files for `origin`'s page as FileChooserRequested does: the shell,
  // Domicile's own screen when the shell may not read the user's files, or the
  // agent when its input set the request off (NoteAgentInput). `answered` runs
  // once, with nothing if the request is canceled, replaced or never answered.
  using FilesAnswered =
      base::OnceCallback<void(const std::optional<std::vector<std::string>>&)>;
  void AskForFiles(const url::Origin& origin,
                   mojom::WebViewFileChooserMode mode,
                   std::vector<std::string> accept,
                   std::vector<mojom::WebViewFileTypePtr> types,
                   std::string suggested_name,
                   std::string folder,
                   FilesAnswered answered);

  // What AskOnceShown runs for each ask, and for taking one back. Only then is
  // it known whose element shows the window, so whether to ask that shell or
  // the user on Domicile's own screen.
  void AskUserForFiles(const GURL& origin,
                       mojom::WebViewFileChooserMode mode,
                       const std::vector<std::string>& accept,
                       std::vector<mojom::WebViewFileTypePtr> types,
                       const std::string& suggested_name,
                       const std::string& folder,
                       FilesAnswered answered);
  void AskUserToOpenLink(const GURL& url,
                         const GURL& site,
                         bool may_remember,
                         ExternalAppAnswered answered);
  void AskUserPrompt(int id,
                     mojom::WebViewPromptPtr prompt,
                     PromptAnswered answered);
  void TakeBackPrompt(int id);
  void AskUserForIdentity(int id,
                          mojom::WebViewIdentityRequestPtr request,
                          IdentityAnswered answered);
  void TakeBackIdentity(int id);

  // Asks the user to sign in on Domicile's own screen, as request `id`. One
  // question per page: a request for the same server and realm shares its
  // answer, and any other is canceled.
  using SignedIn = base::OnceCallback<void(bool sign_in,
                                           const std::string& username,
                                           const std::string& password)>;
  void AskUserToSignIn(int id,
                       const GURL& url,
                       const std::string& realm,
                       bool proxy,
                       bool secure,
                       SignedIn answered);
  void TakeBackSignIn(int id);
  void AskOwnScreenForSignIn(int id,
                             const GURL& url,
                             const std::string& realm,
                             bool proxy,
                             bool secure,
                             SignedIn answered);
  void OwnScreenSignedIn(int id,
                         bool sign_in,
                         const std::string& username,
                         const std::string& password);

  // Copies `url` as text, like Chrome's "copy link address".
  void CopyAddress(content::RenderFrameHost& frame, const GURL& url);

  // Downloads `url` from `frame`'s page; the shell picks the location.
  void SaveFrom(content::RenderFrameHost& frame,
                const GURL& url,
                const content::ContextMenuParams& params,
                bool is_subresource);

  // Makes this guest's WebContents from `params` with this as guest
  // delegate, delegate and observer. Shared by every kind of guest.
  std::unique_ptr<content::WebContents> MakeContents(
      content::WebContents::CreateParams params,
      const GuestCreatedCallback& created);

  // Asks the shell a page's `type` dialog, for GuestDialogs.
  void AskDialog(const GURL& origin,
                 mojom::WebViewDialogType type,
                 const std::string& message,
                 const std::string& default_prompt,
                 GuestDialogs::Closed answer);

  // Takes this page's dialog off the element.
  void WithdrawDialog();

  // Attaches this window to `placeholder`, in `owner`'s page, where `client`
  // hears it. Unless an element already shows it, which the log says.
  bool ShowIn(content::RenderFrameHost& owner,
              content::RenderFrameHost& placeholder,
              mojo::PendingRemote<mojom::WebViewGuestClient> client,
              MayCallback may);

  // Whether this page or one shown in it keeps the screens on.
  bool KeepsScreensOn() const { return wake_lock_ || wake_locks_inside_ > 0; }

  // Finishes AttachToElement once content has a frame safe to swap, or null
  // if the frame went away.
  void AttachWindowTo(content::RenderFrameHost* outer_contents_frame);

  // Handles the showing element going away: drops its pipes and hides the
  // page, like a background tab.
  void ElementGone();

  // Asks the user a question, or takes one back, with `ask`: at once, or, for a
  // new browser window no element has shown yet, once one does. A new window's
  // page loads before the shell shows it, and can ask first: an address that is
  // a download asks where to save as soon as the site answers. Canceled if the
  // window is never shown: see StopWaitingToBeShown.
  void AskOnceShown(base::OnceClosure ask);

  // Points `client_` at an unread pipe, since a window with no element still
  // reports. A reply it needs, such as a file chooser's, is dropped, and the
  // wrapped callbacks treat that as a cancel.
  void Unclient();

  // Closes this guest: via the browser for a browser window, via
  // `domicile-close` for a shell's own page.
  void Close();

  // Closes this guest, an app's page once its `pagehide` and `unload` ran, as in
  // Electron: what they send comes while the app still has the window.
  // CloseContents closes that one, after 500 ms at most.
  void CloseOnceUnloaded();

  // Resends everything the element mirrors to a new element. Resets each
  // report to a fresh guest's values first, so every one is sent.
  void ReportEverything();

  // Sends the link under the pointer to the element if it changed.
  void ReportTargetUrl(const GURL& url);
  // Sends the tooltip, empty while the pointer is outside the page, if it
  // changed. A new one waits kTooltipDelay, as Chrome's does; hiding one, or
  // changing one already shown, is at once.
  void ReportTooltip();
  // Sends the tooltip as it is now, if it changed, at the pointer.
  void SendTooltip();
  // The tooltip to show: none while the pointer is outside the page, or once
  // the widget under it is gone.
  const std::string& TooltipNow() const;
  // The widget under the pointer, or null once it, its view or the page's view
  // is gone.
  content::RenderWidgetHost* PointerWidget() const;
  // The pointer in the page's coordinates. `pointer_` is in the widget under
  // it's, which for a frame in another process are the frame's own.
  gfx::Point PointerInPage(content::RenderWidgetHost& widget) const;
  // Withdraws the shell's picker when its page closes the pipe that asked.
  void PagePickerClosed();

  // Reads the description of the guest's main frame in an isolated world, so
  // the page's own scripts cannot see or change the read.
  void ReadDescription();

  // Reports the description read from `document`, unless a new page
  // replaced it while it was read. A reply that is not a string, as from a
  // frame that could not run the read, reports no description.
  void DescriptionRead(content::WeakDocumentPtr document,
                       base::Value description);

  // Loads the page MoveHistoryFrom left unloaded, once the address the window
  // moved for turned out to be a download or no page at all. In its own
  // browser profile: the window moves back.
  void LoadMovedPage();

  // Sends the page's description to the element if it changed.
  void ReportDescription(const std::string& description);

  // Sends the best of `linked_favicons_` that loads, as a PNG `data:` URL, or
  // no icon when none does.
  void ReportLinkedFavicon();

  // Reads the icon at `index` of `linked_favicons_` in the guest, whose page may
  // load it, at most kFaviconPixels a side.
  void ReadFavicon(size_t index);

  // Sends the largest of `bitmaps`, the icon ReadFavicon read, or reads the
  // next one when the guest could not read it.
  void FaviconRead(int id,
                   int http_status_code,
                   const GURL& image_url,
                   const std::vector<SkBitmap>& bitmaps,
                   const std::vector<gfx::Size>& sizes);

  // Sends the page's icon to the element if it changed.
  void ReportFavicon(const GURL& icon);

  // Sets page fullscreen and tells the renderer and the element, if it
  // changed. The renderer reads it from the widget's visual properties.
  void SetPageFullscreen(bool fullscreen);

  // Checks that the page itself left fullscreen, kLeavesFullscreenWithin after
  // the engine took it out. A page that stays in fills its window and looks
  // stuck while the shell has shrunk the window back, and nothing else would
  // say why. See FullscreenChecked.
  void CheckLeftFullscreen();
  // Reports a fault when `document`, still the page, holds a fullscreen
  // element though the engine left fullscreen. A reply that is not a bool, as
  // from a frame that could not run the read, says nothing.
  void FullscreenChecked(content::WeakDocumentPtr document, base::Value held);

  // Shows `url` as `options` say, or why it may not be shown. See
  // NavigateWith, NavigateForExtension.
  void Load(const GURL& url, const GuestLoadOptions& options);

  // Opens a browser window at `target_url`, with no opener, for a middle click
  // or an extension, or a blocked popup, whose load carries `load`. Never opens
  // an empty window. Returns its page, or null when none opened. `behind` is as
  // for OpenWindowAt.
  WebViewGuest* ReportNewWindow(const GURL& target_url,
                                const GuestLoadOptions& load,
                                bool behind);

  // Reports back/forward availability to the element if it changed.
  // Opens a browser window that takes `step` through a copy of this guest's
  // history; see mojom::WebViewGuest.GoBackInNewWindow.
  void OpenHistoryStep(HistoryStep step);

  //
  // Uses `CanGoBack()`, not `ShouldEnableBackButton()`. The latter stays true
  // over skippable entries for Chrome's long-press history menu; `goBack()`
  // does nothing when `CanGoBack()` is false.
  void ReportHistory();

  // Reports the page's URL and security level to the element if either
  // changed.
  //
  // Both come from `GetVisibleEntry()`, as in Chrome's omnibox, so the
  // padlock always matches the address shown.
  void ReportPage();

  // Reports the page's site's permissions to the element if they changed. A
  // page with no site reports none.
  void ReportSitePermissions();

  // Reports how the page blocks ads and trackers to the element if it
  // changed. PagePrivacy calls it on each change.
  void ReportSitePrivacy();

  // Reports whether the page has a renderer, and why it went away, to the
  // element if either changed. See RenderProcessChanged in the mojom.
  void ReportRenderProcess();

  // Reports the page's failure, or null, to the element if it changed. Run in
  // a task after an error page commits, so Chrome's interstitial helper has
  // taken its warning first.
  void ReportPageFailure(GURL url, int net_error, int http_status);
  void ReportPageFailure(mojom::WebViewPageFailurePtr failure);

  // Reports loading state to the element if it changed. LoadingStateChanged
  // also fires when nothing changed.
  void ReportLoading(bool should_show_loading_ui);

  // Reports load progress to the element if it changed.
  void ReportLoadProgress(double progress);

  // The page's ZoomController, made with its WebContents.
  zoom::ZoomController& Zoom() const;

  // Reports the page's zoom to the element if it changed. Zoom changes when
  // the shell or chrome.tabs sets it or its mode, when another window on the
  // same host changes it (HostZoomMap is per host), or on navigation to a
  // differently zoomed site.
  void ReportZoom();
  // Answers a page's screen or window capture as its app, if it has one,
  // grants it.
  void CaptureScreen(content::WebContents& web_contents,
                     const content::MediaStreamRequest& request,
                     const ScreenGrant& grant,
                     content::MediaResponseCallback callback);

  // Answers `request` when the shell may not: Domicile's own screen asks it, or
  // nothing does. See AskIdentity.
  void KeepIdentityFromShell(const mojom::WebViewIdentityRequest& request,
                             IdentityAnswered answered);
  // The browser window a desktop getUserMedia() `request` names for
  // capture without the picker, if it names one (see FindWindowSourcesWith).
  std::optional<std::string> NamedWindowSource(
      const content::MediaStreamRequest& request) const;

  // Reports find results to the element if they changed. `0, 0` means no
  // find.
  void ReportFind(int matches, int active_match);

  // Ends the current find so late replies are dropped and the next Find starts
  // a new search, and tells the element.
  void EndFind();

  // Finishes CreateAndAttach once content has a frame safe to swap.
  // `outer_contents_frame` is null if the frame went away or beforeunload
  // refused; dropping `guest` then cleans up.
  static void Attach(std::unique_ptr<WebViewGuest> guest,
                     content::RenderFrameHost* outer_contents_frame);

  // Owned until Attach hands it to the outer WebContents; this object then
  // owns itself. A browser window keeps it and attaches it unowned. See the
  // destructor.
  std::unique_ptr<content::WebContents> owned_guest_contents_;
  raw_ptr<content::WebContents> guest_contents_ = nullptr;

  // The private context this page is in, or null for an ordinary page or once
  // the page is destroyed, which is reported to BrowserWindowHost.
  raw_ptr<content::BrowserContext> private_context_ = nullptr;

  // The <webview>'s document. An id, not a pointer, so it cannot dangle.
  content::GlobalRenderFrameHostId owner_rfh_id_;

  // Set by Attach. Self-destruction in WebContentsDestroyed is only correct
  // once nobody else holds a unique_ptr to this.
  bool self_owned_ = false;

  // See popup_window().
  const std::optional<int> popup_window_;

  // See extension_popup().
  const bool extension_popup_;

  // ChooseDownloadPath was answered.
  void DownloadAnswered();

  // Whether a page opened this window as a popup or as its picture-in-picture
  // window, which may move and resize it. See SetContentsBounds.
  bool opened_as_popup_ = false;

  // See window_id().
  const std::string window_id_;

  // See PinToApp.
  std::string app_host_;

  // See ShowAsWebApp.
  bool web_app_ = false;

  // Whose <webview> this page is in. kShell for a browser window. See
  // CreateAndAttach.
  WebViewEmbedder embedder_ = WebViewEmbedder::kShell;

  // What the document that asks things of this page may do. Set before any can:
  // whenever `receiver_` is bound, and by AskedBy. Until then no: an Electron
  // app's page can ask before an element shows it, and Domicile's own screen
  // asks the user.
  MayCallback may_ =
      base::BindRepeating([](const PermissionUse&) { return false; });

  // A browser window's owner: the shell's WebContents, which survives shell
  // reloads. Null for a shell's own page, which uses `owner_rfh_id_`.
  base::WeakPtr<content::WebContents> owner_contents_;

  // True between AttachToElement and AttachWindowTo; a second element is
  // refused meanwhile.
  bool attaching_ = false;

  // What a new browser window's page asked before an element first showed it,
  // oldest first. Engaged only until then, or until StopWaitingToBeShown. See
  // AskOnceShown.
  std::optional<std::vector<base::OnceClosure>> asked_before_shown_;

  // The last reported content size, resent to a new element.
  std::optional<gfx::Size> content_size_;

  // The newest context menu sent to the element: its id (0 before the first),
  // its frame, the document that was in it, its params and its extension items.
  int context_menu_id_ = 0;
  content::GlobalRenderFrameHostId context_menu_frame_;
  content::WeakDocumentPtr context_menu_document_;
  std::optional<content::ContextMenuParams> context_menu_params_;
  std::unique_ptr<GuestExtensionMenu> context_menu_extensions_;

  // Null until the address bar first asks. See ExtensionKeywords().
  std::unique_ptr<GuestExtensionKeywords> extension_keywords_;

  // Whether an agent's input, not a person's, last pressed or keyed in this
  // page. See NoteAgentInput.
  bool agent_drove_last_ = false;

  // See KeepAgentOn.
  std::optional<url::Origin> agent_site_;
  // See KeepAgentToFile().
  bool agent_keeps_to_file_ = false;

  // The element's `unseen`. See unseen().
  bool unseen_ = false;

  // The agent seat that did, when named. See agent_seat_driving().
  std::optional<std::string> agent_seat_driving_;

  // The file request held for an agent, and its answer, which runs with
  // nothing if it is dropped. See AskForFiles.
  std::optional<AgentFileRequest> agent_file_request_;
  FilesAnswered agent_files_answered_;

  int last_files_ = 0;

  // Takes back the file request Domicile's own screen has, if any.
  base::ScopedClosureRunner own_screen_files_;

  // How many of AskPrompt's wait for their answers.
  int unanswered_prompts_ = 0;

  // The unanswered prompts that go when the page does.
  std::set<int> page_prompts_;

  // Takes back each prompt Domicile's own screen has, by its number.
  std::map<int, base::ScopedClosureRunner> own_screen_prompts_;

  // Takes back the link Domicile's own screen asks to open, if any.
  base::ScopedClosureRunner own_screen_link_;
  // The site the page was on when it last asked to open an application, until
  // it goes to another.
  std::optional<url::Origin> link_asked_on_;

  // The one sign-in of this page's that Domicile's own screen has.
  struct OwnSignIn {
    // The request that put it up.
    int first = 0;
    GURL url;
    std::string realm;
    bool proxy = false;
    // Every request it answers, by number.
    std::map<int, SignedIn> waiting;
    // Takes it back.
    base::ScopedClosureRunner asking;
  };
  std::optional<OwnSignIn> own_sign_in_;

  // The user canceled a sign-in on Domicile's own screen and did nothing in
  // this page since. That screen covers the desk, so a page that asks again
  // on its own could hold it.
  bool own_sign_in_refused_ = false;

  // Ends the step of signing in with an account that is kept from the shell,
  // if any, whether or not Domicile's own screen asks it.
  base::ScopedClosureRunner own_identity_;

  // The device request Domicile's own screen has, if any.
  std::optional<OwnScreenDeviceRequest> own_screen_device_;

  // The devices found while this page's request for one waits its turn.
  std::optional<std::vector<mojom::WebViewDevicePtr>> waiting_devices_;

  mojo::Receiver<mojom::WebViewGuest> receiver_;

  // The element. Bound from creation, so every report has a receiver.
  mojo::Remote<mojom::WebViewGuestClient> client_;
  WebViewTurns turns_;
  // This page's own number in them.
  const int asker_ = turns_.Join();

  // Last-reported values, used to skip unchanged reports. Each starts at the
  // element's initial value, so a fresh guest sends nothing redundant.
  bool reported_can_go_back_ = false;
  bool reported_can_go_forward_ = false;

  bool reported_loading_ = false;
  double reported_load_progress_ = 0.0;
  GURL reported_url_;
  // See AddressKnown and OnFirstAddress.
  bool address_known_ = false;
  base::RepeatingClosureList first_address_;
  mojom::WebViewSecurity reported_security_ = mojom::WebViewSecurity::kNeutral;
  double reported_zoom_ = 1.0;
  // Whether MoveHistoryFrom put the old page in the history without loading it,
  // and no page has loaded since. See LoadMovedPage.
  bool moved_page_unloaded_ = false;
  // Whether that page waits to load in its own profile. See LoadMovedPageHere.
  bool moved_page_returning_ = false;
  // The browser profile that page was in, or empty with no such page.
  std::string moved_page_profile_;
  GURL reported_favicon_;
  // The icons the page links, best first. `reported_favicon_` holds one of them
  // as a `data:` URL. See ReportLinkedFavicon.
  std::vector<GURL> linked_favicons_;
  // The one of them shown or being read, or past the last when none loads.
  size_t favicon_shown_ = 0;
  std::string reported_description_;
  // Unretained: both are members, so neither runs after this is gone.
  PacedReport favicon_reports_{
      base::BindRepeating(&WebViewGuest::ReportLinkedFavicon,
                          base::Unretained(this))};
  PacedReport description_reads_{base::BindRepeating(
      &WebViewGuest::ReadDescription, base::Unretained(this))};
  GURL reported_target_url_;
  mojom::WebViewRenderProcess reported_render_process_ =
      mojom::WebViewRenderProcess::kRunning;
  int reported_exit_code_ = 0;
  // Null while the page loaded.
  mojom::WebViewPageFailurePtr reported_page_failure_;
  // The renderer's last link, which stays set while the pointer is outside the
  // page. See PreHandleMouseEvent.
  GURL renderer_target_url_;
  // The last tooltip of the widget under the pointer, which stays set while
  // the pointer is outside the page, and the one the shell has. See
  // DomicileTooltip.
  std::string tooltip_;
  std::string reported_tooltip_;
  // The widget under the pointer, as RenderWidgetHost::FromID's arguments: a
  // frame's widget can go away under it. See DomicileMouseEventTo.
  int pointer_process_ = 0;
  int pointer_routing_ = 0;
  // Runs out when a new tooltip shows. See ReportTooltip.
  base::OneShotTimer tooltip_delay_;
  // When the tooltip that waits on `tooltip_delay_` started waiting, so its
  // report says how long it waited.
  base::TimeTicks tooltip_waits_since_;
  // Where the pointer last was over the page, in the DIPs of the widget under
  // it, and whether it is over the page now. See PreHandleMouseEvent.
  gfx::Point pointer_;
  bool pointer_inside_ = false;
  // The last resend-form prompt's number, or 0, and its answer. See
  // ShowRepostFormWarningDialog.
  int resend_prompt_ = 0;
  base::CancelableOnceCallback<void(bool, int, std::string)> resend_answered_;
  // The unresponsive-page prompt's number while it is asked, or 0. See
  // RendererUnresponsive.
  int unresponsive_prompt_ = 0;
  // The widget it asks about, as RenderWidgetHost::FromID's arguments.
  std::pair<int, int> unresponsive_widget_;
  // Whether the page is fullscreen. Also what IsFullscreenForTabOrPending
  // answers, so the renderer's state and the element's never differ.
  bool page_fullscreen_ = false;
  // Runs out kLeavesFullscreenWithin after the page leaves fullscreen. See
  // CheckLeftFullscreen.
  base::OneShotTimer left_fullscreen_check_;
  // Tells the element of the page's sound, if it changed. See SoundChanged in
  // the mojom.
  void ReportSound();
  // Mutes the page if its site is muted, and stops muting it if not.
  void ApplySiteMuted();
  // Runs until a page that went quiet counts as such.
  base::OneShotTimer went_quiet_;
  // Whether the page is muted because its site is. One an extension muted stays
  // so.
  bool muted_for_site_ = false;
  // The last SoundChanged sent.
  bool reported_playing_ = false;
  bool reported_muted_ = false;

  // The Escape pressed last in an extension's popup. See WatchEscape.
  std::unique_ptr<EscapeWatch> escape_;

  // Whether the page holds a screen wake lock. See ScreenWakeLockChanged.
  bool wake_lock_ = false;
  // How many pages shown in this one keep the screens on.
  int wake_locks_inside_ = 0;

  // The page's open dialog. See RunJavaScriptDialog.
  GuestDialogs dialogs_;
  // See AddDialogOpenedCallback.
  base::RepeatingClosureList dialog_opened_;

  // The last sign-in request's number, and the one the shell is asked now,
  // or 0 for none. See AskToSignIn.
  int last_sign_in_ = 0;
  int open_sign_in_ = 0;

  // The same for AskIdentity.
  int last_identity_ = 0;
  int open_identity_ = 0;
  // The page's pickers, each with the frame that asked, and the one the
  // shell is asked now, or none. See Pick.
  mojo::ReceiverSet<mojom::PagePicker, content::GlobalRenderFrameHostId>
      page_pickers_;
  std::optional<mojo::ReceiverId> open_picker_;
  // Whether AskToClose is waiting on the page's beforeunload.
  bool asked_to_close_ = false;
  // Whether CloseContents comes next for an app's page that is closing.
  bool unloaded_to_close_ = false;

  // How many of the page's downloads are waiting on ChooseDownloadPath, and
  // whether the page closed itself meanwhile, which waits for them.
  int downloads_asking_ = 0;
  bool closes_once_answered_ = false;
  // See LeftItsWindow.
  bool left_its_window_ = false;
  // Whether UnloadForExit ran, and its callback until the page is done. A page
  // destroyed first is done too: every page waits on the last one.
  bool unloading_for_exit_ = false;
  base::ScopedClosureRunner unloaded_for_exit_;

  // The current find's text, or empty. Decides whether a Find is the next
  // match or a new search.
  std::u16string find_text_;

  // The request id that began the current find. Content's ids increase, so
  // older replies are stale.
  int find_session_id_ = 0;

  int reported_find_matches_ = 0;
  int reported_find_active_match_ = 0;

  // NextMatchCount's asks still waiting, by the order they came in: the pipe
  // to the page's PageMatchesAgent and the shell's answer.
  struct MatchWaiter {
    mojo::AssociatedRemote<mojom::PageMatches> page;
    NextMatchCountCallback callback;
  };
  // Answers ask `id` with `next` and forgets it; nothing for one already
  // answered.
  void MatchCountAnswered(int id, std::optional<int32_t> next);
  // The frame FindLogin looks in: the one focused in the page, whether or not
  // the user's keyboard is in the page now, or the main one.
  content::RenderFrameHost& LoginFrame();
  // Binds `agent` to `frame`'s PageLoginAgent. The frame going resets it,
  // which answers its asks with nothing.
  static void BindLoginAgent(content::RenderFrameHost& frame,
                             mojo::AssociatedRemote<mojom::PageLogin>& agent);
  // Answers AskForLogin, if it is waiting.
  void AnswerLogin(mojom::PageLoginValuesPtr login);

  mojo::AssociatedRemote<mojom::PageLogin> login_frame_;
  // The document `login_frame_` was bound for last.
  content::WeakDocumentPtr login_document_;
  std::optional<LoginPage> login_page_;
  mojo::AssociatedRemote<mojom::PageLogin> login_page_frame_;
  AskForLoginCallback login_callback_;

  std::map<int, MatchWaiter> match_waiters_;
  int next_match_waiter_ = 0;

  // The element's picking and outlining. Null until it asks for either, and
  // gone with it.
  PageElementPicker& ElementPicker();
  // Ends both, for a page the shell may not read.
  void StopFollowing();
  std::unique_ptr<PageElementPicker> element_picker_;

  // Where else the element's page is drawn. Null until it asks, and gone with
  // it.
  std::unique_ptr<PagePlaces> page_places_;
  void BindPagePlaces(
      mojo::PendingAssociatedReceiver<mojom::PagePlaces> receiver);

  // The last SitePermissionsChanged sent. Empty, as the element starts.
  std::vector<
      std::pair<mojom::WebViewPermission, mojom::WebViewPermissionSetting>>
      reported_site_permissions_;

  // The last SitePrivacyChanged sent. Null, as the element starts.
  mojom::WebViewSitePrivacyPtr reported_site_privacy_;

  // The profile's settings, watched for ReportSitePermissions. Reset in
  // WebContentsDestroyed, with the zoom subscription.
  base::ScopedObservation<HostContentSettingsMap, content_settings::Observer>
      settings_observation_{this};

  // The profile's downloads, watched for ones this page starts. Reset in
  // WebContentsDestroyed, since a download with no WebContents would then
  // match.
  base::ScopedObservation<content::DownloadManager,
                          content::DownloadManager::Observer>
      download_manager_observation_{this};

  // The page's ZoomController, whose changes include other windows on the
  // same host and manual zoom, which HostZoomMap never sees. Reset in
  // WebContentsDestroyed, with the controller's WebContents.
  base::ScopedObservation<zoom::ZoomController, zoom::ZoomObserver>
      zoom_observation_{this};

  // See AddFocusedCallback.
  base::RepeatingClosureList focused_callbacks_;

  // See KeepFullFrameRate.
  bool full_frame_rate_ = false;

  // For a window a page in an app's <webview> asked for, the frame that did.
  // See DidOpenRequestedURL.
  GuestLoadOptions opened_by_;

  // See DecideWindowsWith; null when windows open as a browser's do.
  WindowOpening window_opening_;
  // See TakeContextMenusWith.
  ContextMenuTaking context_menu_taking_;
  // See DecideNavigationsWith and DecideUnloadsWith.
  NavigationDeciding navigation_deciding_;
  UnloadDeciding unload_deciding_;
  // See HearSizesWith; null for a browser's page.
  SizeHearing size_hearing_;
  // See ReportToApp; null for a browser's page.
  base::WeakPtr<AppPage> app_page_;
  // See FindWindowSourcesWith.
  WindowSourceFinding window_source_finding_;

  // See AddZoomChangedCallback.
  base::RepeatingCallbackList<void(double, double)> zoom_callbacks_;

  // A document's getDisplayMedia() request that is not answered yet.
  struct ScreenAsk {
    content::WeakDocumentPtr document;
    // Its place among every page's pickers, and its picker, null while it
    // waits. The picker goes first, so the next opens after it closed.
    std::unique_ptr<PickerTurns::Turn> turn;
    std::unique_ptr<ScreenChoice> choice;
  };

  // Drops the asks of documents that are gone, which closes their pickers.
  void EndLeftScreenAsks();

  // By a number of their own. Each leaves when the page is answered.
  std::map<int, ScreenAsk> screen_asks_;
  int next_screen_ask_ = 0;

  // The cameras and microphones the shell let the current page capture.
  GivenCaptures given_captures_;

  // Invalidated when the page links another icon or commits, so a read of
  // the last one reports nothing.
  base::WeakPtrFactory<WebViewGuest> favicon_reads_{this};

  base::WeakPtrFactory<WebViewGuest> weak_factory_{this};
};

// Binds WebViewGuestHost, the interface a <webview> uses to create a guest.
// `created` runs on every guest; see GuestCreatedCallback.
//
// This does no access control beyond `embedder`'s and `may`'s. The caller must bind it
// only for the shell's document or an app's own; see
// PopulateChromeFrameBinders.
void BindWebViewGuestHost(
    content::RenderFrameHost* frame,
    mojo::PendingReceiver<mojom::WebViewGuestHost> receiver,
    GuestCreatedCallback created,
    WebViewEmbedder embedder,
    MayCallback may);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WEB_VIEW_GUEST_H_
