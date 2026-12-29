// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/web_view_guest.h"

#include <algorithm>
#include <limits>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <tuple>
#include <utility>
#include <vector>

#include "base/auto_reset.h"
#include "base/check.h"
#include "base/check_op.h"
#include "base/containers/span.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/ptr_util.h"
#include "base/memory/ref_counted_memory.h"
#include "base/memory/self_deleting.h"
#include "base/no_destructor.h"
#include "base/notreached.h"
#include "base/numerics/safe_conversions.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/supports_user_data.h"
#include "base/task/bind_post_task.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "base/types/expected.h"
#include "components/domicile/browser/agent_site.h"
#include "components/domicile/browser/browser_window_listing.h"
#include "components/domicile/browser/context_menu.h"
#include "components/domicile/browser/desk_downloads.h"
#include "components/domicile/browser/desk_faults.h"
#include "components/domicile/browser/desk_lock.h"
#include "components/domicile/browser/dragged_files.h"
#include "components/domicile/browser/escape_watch.h"
#include "components/domicile/browser/extension_tray_entry.h"
#include "components/domicile/browser/favicon_bitmap.h"
#include "components/domicile/browser/favicon_candidates.h"
#include "components/domicile/browser/file_choice.h"
#include "components/domicile/browser/frame_edits.h"
#include "components/domicile/browser/held_modifiers.h"
#include "components/domicile/browser/history_menu.h"
#include "components/domicile/browser/page_matches.h"
#include "components/domicile/browser/page_privacy.h"
#include "components/domicile/browser/page_sinks.h"
#include "components/domicile/browser/placeholder_stage.h"
#include "components/domicile/browser/popup_blocking.h"
#include "components/domicile/browser/portal_file_chooser.h"
#include "components/domicile/browser/portal_picker.h"
#include "components/domicile/browser/render_process.h"
#include "components/domicile/browser/screen_capture.h"
#include "components/domicile/browser/shortcut_registry.h"
#include "components/domicile/browser/site_permissions.h"
#include "components/domicile/browser/site_privacy.h"
#include "components/domicile/browser/tab_share.h"
#include "components/domicile/browser/unfocused_web_views.h"
#include "components/domicile/browser/web_view_in_page.h"
#include "components/domicile/browser/web_view_url.h"
#include "components/domicile/common/domicile_scheme.h"
#include "components/domicile/mojom/page_matches.mojom.h"
#include "components/download/public/common/download_item.h"
#include "components/permissions/permission_decision_auto_blocker.h"
#include "components/permissions/permissions_client.h"
#include "components/security_interstitials/content/security_interstitial_page.h"
#include "components/security_interstitials/content/security_interstitial_tab_helper.h"
#include "components/security_interstitials/content/ssl_blocking_page.h"
#include "components/security_interstitials/core/controller_client.h"
#include "components/security_state/content/content_utils.h"
#include "components/security_state/core/security_state.h"
#include "components/user_prefs/user_prefs.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/desktop_media_id.h"
#include "content/public/browser/desktop_streams_registry.h"
#include "content/public/browser/document_picture_in_picture_window_controller.h"
#include "content/public/browser/document_service.h"
#include "content/public/browser/domicile_agent_input.h"
#include "content/public/browser/domicile_clipboard.h"
#include "content/public/browser/download_item_utils.h"
#include "content/public/browser/favicon_status.h"
#include "content/public/browser/host_zoom_map.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/navigation_entry.h"
#include "content/public/browser/navigation_entry_restore_context.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/page.h"
#include "content/public/browser/page_navigator.h"
#include "content/public/browser/picture_in_picture_window_controller.h"
#include "content/public/browser/reload_type.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/render_view_host.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/restore_type.h"
#include "content/public/browser/site_instance.h"
#include "content/public/browser/storage_partition.h"
#include "content/public/browser/storage_partition_config.h"
#include "content/public/browser/unowned_inner_web_contents_client.h"
#include "content/public/browser/web_contents_media_capture_id.h"
#include "content/public/common/drop_data.h"
#include "content/public/common/javascript_dialog_type.h"
#include "content/public/common/referrer.h"
#include "content/public/common/result_codes.h"
#include "content/public/common/stop_find_action.h"
#include "content/public/common/url_constants.h"
#include "media/mojo/mojom/capture_handle.mojom.h"
#include "mojo/public/cpp/bindings/associated_remote.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "mojo/public/cpp/bindings/message.h"
#include "mojo/public/cpp/bindings/self_owned_receiver.h"
#include "net/base/net_errors.h"
#include "net/base/registry_controlled_domains/registry_controlled_domain.h"
#include "net/http/http_request_headers.h"
#include "net/http/http_response_headers.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_provider.h"
#include "third_party/blink/public/common/context_menu_data/context_menu_data.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/loader/network_utils.h"
#include "third_party/blink/public/common/page/page_zoom.h"
#include "third_party/blink/public/common/page_state/page_state.h"
#include "third_party/blink/public/mojom/choosers/file_chooser.mojom.h"
#include "third_party/blink/public/mojom/context_menu/context_menu.mojom.h"
#include "third_party/blink/public/mojom/favicon/favicon_url.mojom.h"
#include "third_party/blink/public/mojom/frame/find_in_page.mojom.h"
#include "third_party/blink/public/mojom/frame/fullscreen.mojom.h"
#include "third_party/blink/public/mojom/frame/media_player_action.mojom.h"
#include "third_party/blink/public/mojom/frame/user_activation_notification_type.mojom.h"
#include "third_party/blink/public/mojom/manifest/display_mode.mojom.h"
#include "third_party/blink/public/mojom/media/capture_handle_config.mojom.h"
#include "third_party/blink/public/mojom/picture_in_picture_window_options/picture_in_picture_window_options.mojom.h"
#include "third_party/blink/public/mojom/window_features/window_features.mojom.h"
#include "third_party/skia/include/core/SkBitmap.h"
#include "ui/base/mojom/window_open_disposition.mojom-shared.h"
#include "ui/base/page_transition_types.h"
#include "ui/events/keycodes/dom/dom_code.h"
#include "ui/events/keycodes/dom/dom_key.h"
#include "ui/events/keycodes/dom/keycode_converter.h"
#include "ui/gfx/geometry/point_conversions.h"
#include "ui/gfx/geometry/point_f.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/image/image.h"

namespace domicile {
namespace {

// A history entry for `contents` at `url`, as a restored window's: a reload,
// from nobody.
std::unique_ptr<content::NavigationEntry> RestoredEntry(
    const GURL& url,
    const std::u16string& title,
    content::WebContents& contents) {
  std::unique_ptr<content::NavigationEntry> entry =
      content::NavigationController::CreateNavigationEntry(
          url, content::Referrer(), /*initiator_origin=*/std::nullopt,
          /*initiator_base_url=*/std::nullopt, ui::PAGE_TRANSITION_RELOAD,
          /*is_renderer_initiated=*/false, /*extra_headers=*/std::string(),
          contents.GetBrowserContext(), /*blob_url_loader_factory=*/nullptr);
  entry->SetTitle(title);
  return entry;
}

// Bad-message reason for a CreateGuest naming another document's frame.
constexpr char kNotItsOwnFrame[] =
    "domicile: a <webview> may only ask for a guest for its own frame.";

// Bad-message reason for a second waiting CreateGuest on one pipe.
constexpr char kOneGuest[] =
    "domicile: a <webview> may only ask for one guest.";

// Bad-message reason for an AskForLogin with no https address or no field.
constexpr char kNoLoginForm[] =
    "domicile: a <webview> may only ask for a login at an https address, with "
    "a username or a password.";

// The desk's browser windows. See SetBrowserWindowHost.
BrowserWindowHost* g_browser_window_host = nullptr;

// The browser profile of the page whose link OpenURLFromTab is opening, or
// null. See IsOpeningFromLink.
content::BrowserContext* g_opening_from_link = nullptr;

BrowserWindowHost& Host() {
  // //chrome sets it in StartDesk, before any profile can bind anything. A
  // guest finding none means the fork never set it.
  CHECK(g_browser_window_host);
  return *g_browser_window_host;
}

// The size to float a page's document picture-in-picture window at: what the
// page asked for, no smaller than Chrome's kMinWindowSize, or a square near
// what Chrome gives a page that asks for none.
gfx::Size PictureInPictureSize(
    const blink::mojom::PictureInPictureWindowOptions& options) {
  constexpr gfx::Size kMinSize(240, 52);
  constexpr gfx::Size kDefaultSize(300, 300);
  if (options.width == 0 || options.height == 0) {
    return kDefaultSize;
  }
  gfx::Size size(base::saturated_cast<int>(options.width),
                 base::saturated_cast<int>(options.height));
  size.SetToMax(kMinSize);
  return size;
}

// The capture handle `capturer`, of `origin`, sees of a capture of
// `captured`, or null where the captured page withholds it. As Chrome's
// CreateCaptureHandle (desktop_capture_devices_util.cc).
media::mojom::CaptureHandlePtr CaptureHandleFor(content::WebContents& capturer,
                                                const url::Origin& origin,
                                                content::WebContents& captured) {
  if (origin.opaque()) {
    return nullptr;
  }
  content::RenderFrameHost& captured_frame =
      captured.GetPrimaryPage().GetMainDocument();
  const blink::mojom::CaptureHandleConfig& config =
      captured.GetPrimaryPage().GetCaptureHandleConfig();
  if (!config.all_origins_permitted &&
      std::ranges::none_of(config.permitted_origins,
                           [&origin](const url::Origin& permitted) {
                             return origin.IsSameOriginWith(permitted);
                           })) {
    return nullptr;
  }
  // Private pages see no handle across pages, nor show one.
  if (&capturer.GetPrimaryPage().GetMainDocument() != &captured_frame &&
      (capturer.GetBrowserContext()->IsOffTheRecord() ||
       captured.GetBrowserContext()->IsOffTheRecord())) {
    return nullptr;
  }
  if (!config.expose_origin && config.capture_handle.empty()) {
    return nullptr;
  }
  media::mojom::CaptureHandlePtr handle = media::mojom::CaptureHandle::New();
  if (config.expose_origin) {
    handle->origin = captured_frame.GetLastCommittedOrigin();
  }
  handle->capture_handle = config.capture_handle;
  return handle;
}

content::WebContentsMediaCaptureId CaptureIdOf(content::WebContents& captured,
                                               bool mute) {
  content::RenderFrameHost& page = captured.GetPrimaryPage().GetMainDocument();
  return content::WebContentsMediaCaptureId(
      page.GetProcess()->GetDeprecatedID(), page.GetRoutingID(),
      /*disable_local_echo=*/mute);
}

// `answer`, with browser window `window`'s sound in place of its own, muted
// while captured if `mute`; just `answer` without a window, or once either has
// closed.
blink::mojom::StreamDevicesSetPtr WithWindowSound(
    base::WeakPtr<content::WebContents> capturer,
    const std::optional<std::string>& window,
    bool mute,
    blink::mojom::StreamDevicesSetPtr answer) {
  if (!capturer || !window || !answer) {
    return answer;
  }
  WebViewGuest* const heard =
      Host().Find(*capturer->GetBrowserContext(), *window);
  return heard ? WithSoundOf(CaptureIdOf(heard->contents(), mute),
                             std::move(answer))
               : std::move(answer);
}

// The answer for `capturer`'s `getDisplayMedia()` of browser window
// `window`'s page as a tab, or null once either has closed. See ScreenChoice.
blink::mojom::StreamDevicesSetPtr BrowserWindowTab(
    base::WeakPtr<content::WebContents> capturer,
    const url::Origin& origin,
    bool audio,
    bool mute,
    const std::string& window) {
  if (!capturer) {
    return nullptr;
  }
  WebViewGuest* const guest =
      Host().Find(*capturer->GetBrowserContext(), window);
  if (guest == nullptr) {
    return nullptr;
  }
  content::WebContents& captured = guest->contents();
  // As Chrome's own tab capture (desktop_capture_devices_util.cc).
  const int zoom_percent = base::ClampRound(
      100 * blink::ZoomLevelToZoomFactor(
                content::HostZoomMap::GetZoomLevel(&captured)));
  return TabCapture(CaptureIdOf(captured, mute),
                    CaptureHandleFor(*capturer, origin, captured), zoom_percent,
                    audio);
}

// The answer for `capturer`'s `getDisplayMedia()` of browser window `window`
// picked in the desktop's picker: its page as a tab (BrowserWindowTab), or
// null for a window that shows views, or once either has closed. A tab is the
// page alone, so an Electron app's views (Claude's chat) would be left out;
// null has ScreenChoice take the desktop's own cast of the window, which draws
// them.
blink::mojom::StreamDevicesSetPtr PickedBrowserWindowTab(
    base::WeakPtr<content::WebContents> capturer,
    const url::Origin& origin,
    bool audio,
    bool mute,
    const std::string& window) {
  if (ShowsViews(ListedBrowserWindows(), window)) {
    VLOG(1) << "domicile: a picked browser window shows views, so it is "
               "shared as the desktop casts it rather than as a tab.";
    return nullptr;
  }
  return BrowserWindowTab(std::move(capturer), origin, audio, mute, window);
}

// Lists the browser window `devices` captures as a tab as shared, while the
// capture runs. Null for a capture of anything else, which the desktop casts
// and lists itself.
std::unique_ptr<content::MediaStreamUI> ShareOf(
    const blink::mojom::StreamDevicesSet& devices) {
  const std::optional<content::WebContentsMediaCaptureId> tab =
      CapturedTab(devices);
  if (!tab.has_value()) {
    return nullptr;
  }
  content::WebContents* page =
      content::WebContents::FromRenderFrameHost(content::RenderFrameHost::FromID(
          tab->render_process_id, tab->main_render_frame_id));
  if (page == nullptr) {
    // It closed as it was picked, so the capture fails.
    return nullptr;
  }
  return std::make_unique<TabShare>(base::BindOnce(
      [](base::WeakPtr<content::WebContents> page,
         base::RepeatingClosure stop) {
        return page ? Host().Share(*page, std::move(stop))
                    : base::ScopedClosureRunner();
      },
      page->GetWeakPtr()));
}

// The context a guest's page is made in: `owner`, or BrowserWindowHost's
// for a private guest or one that names a profile.
content::BrowserContext* ContextFor(content::BrowserContext& owner,
                                    bool private_browsing,
                                    const std::string& profile) {
  if (!private_browsing && profile.empty()) {
    return &owner;
  }
  content::BrowserContext* context =
      &Host().ContextFor(owner, private_browsing, profile);
  if (context->IsOffTheRecord()) {
    // guard-webview-private.sh reads this to tell "never asked for" from
    // "asked for and shared the user's storage".
    LOG(INFO) << "domicile: made a private guest.";
  }
  return context;
}

// The params a guest's page is made from: in ContextFor's context, and in
// `partition` through a guest SiteInstance when there is one. Content keeps a
// guest SiteInstance's partition across navigations and new windows.
content::WebContents::CreateParams ParamsFor(
    content::BrowserContext& owner,
    bool private_browsing,
    const std::string& profile,
    const std::optional<WebViewPartition>& partition) {
  content::BrowserContext* context =
      ContextFor(owner, private_browsing, profile);
  if (!partition.has_value()) {
    return content::WebContents::CreateParams(context);
  }
  // guard-webview-partition.sh reads this to tell "never asked for" from
  // "asked for and shared the user's storage".
  LOG(INFO) << "domicile: made a guest in partition "
            << WebViewPartitionAttribute(*partition) << ".";
  return content::WebContents::CreateParams(
      context, content::SiteInstance::CreateForGuest(
                   context, content::StoragePartitionConfig::Create(
                                context, kWebViewPartitionDomain,
                                partition->name, !partition->persist)));
}

// Storage for SetInspect's callback.
InspectCallback& InspectSlot() {
  static base::NoDestructor<InspectCallback> inspect;
  return *inspect;
}

// Storage for SetPrint's callback.
PrintCallback& PrintSlot() {
  static base::NoDestructor<PrintCallback> print;
  return *print;
}

// Storage for SetAddToDictionary's callback.
AddToDictionaryCallback& AddToDictionarySlot() {
  static base::NoDestructor<AddToDictionaryCallback> add;
  return *add;
}

// Storage for SetExtensionMenus's callback.
ExtensionMenusCallback& ExtensionMenusSlot() {
  static base::NoDestructor<ExtensionMenusCallback> menus;
  return *menus;
}

// Storage for SetExtensionKeywords's callback.
ExtensionKeywordsCallback& ExtensionKeywordsSlot() {
  static base::NoDestructor<ExtensionKeywordsCallback> keywords;
  return *keywords;
}

// Storage for SetExtensionKeys's callback.
ExtensionKeysCallback& ExtensionKeysSlot() {
  static base::NoDestructor<ExtensionKeysCallback> keys;
  return *keys;
}

// Storage for SetPersonKeyed's callback.
PersonKeyedCallback& PersonKeyedSlot() {
  static base::NoDestructor<PersonKeyedCallback> keyed;
  return *keyed;
}

// Storage for SetUnseenChanged's callback.
UnseenChangedCallback& UnseenChangedSlot() {
  static base::NoDestructor<UnseenChangedCallback> changed;
  return *changed;
}

// Storage for SetAskOwnScreenForFiles's callback.
AskOwnScreenForFilesCallback& AskOwnScreenForFilesSlot() {
  static base::NoDestructor<AskOwnScreenForFilesCallback> ask;
  return *ask;
}

// Storage for SetAskOwnScreenPrompt's callback.
AskOwnScreenPromptCallback& AskOwnScreenPromptSlot() {
  static base::NoDestructor<AskOwnScreenPromptCallback> ask;
  return *ask;
}

// Storage for SetAskOwnScreenForDevice's callback.
AskOwnScreenForDeviceCallback& AskOwnScreenForDeviceSlot() {
  static base::NoDestructor<AskOwnScreenForDeviceCallback> ask;
  return *ask;
}

// Storage for SetAskOwnScreenToOpenLink's callback.
AskOwnScreenToOpenLinkCallback& AskOwnScreenToOpenLinkSlot() {
  static base::NoDestructor<AskOwnScreenToOpenLinkCallback> ask;
  return *ask;
}

// Storage for SetAskOwnScreenToSignIn's callback.
AskOwnScreenToSignInCallback& AskOwnScreenToSignInSlot() {
  static base::NoDestructor<AskOwnScreenToSignInCallback> ask;
  return *ask;
}

// Storage for SetAskOwnScreenForIdentity's callback.
AskOwnScreenForIdentityCallback& AskOwnScreenForIdentitySlot() {
  static base::NoDestructor<AskOwnScreenForIdentityCallback> ask;
  return *ask;
}

// Whether a yes to a prompt gives a site or an extension something, rather than
// only says what the page does next.
bool HandsSomethingOver(mojom::WebViewPromptKind kind) {
  switch (kind) {
    case mojom::WebViewPromptKind::kFileView:
    case mojom::WebViewPromptKind::kFileEdit:
    case mojom::WebViewPromptKind::kFileDangerous:
    case mojom::WebViewPromptKind::kFileInsecure:
    case mojom::WebViewPromptKind::kClientCertificate:
    case mojom::WebViewPromptKind::kBluetoothPin:
    case mojom::WebViewPromptKind::kBluetoothConfirm:
    case mojom::WebViewPromptKind::kExtensionPermissions:
    case mojom::WebViewPromptKind::kExtensionInstall:
    case mojom::WebViewPromptKind::kExtensionReEnable:
      return true;
    case mojom::WebViewPromptKind::kFileRestricted:
    case mojom::WebViewPromptKind::kResendForm:
    case mojom::WebViewPromptKind::kUnresponsive:
      return false;
  }
  NOTREACHED();
}

// Whether `kind` asks about the page itself, so its question goes when the page
// does. The others outlive it, or whoever asks withdraws them.
bool GoesWithItsPage(mojom::WebViewPromptKind kind) {
  switch (kind) {
    case mojom::WebViewPromptKind::kFileView:
    case mojom::WebViewPromptKind::kFileEdit:
    case mojom::WebViewPromptKind::kFileRestricted:
    case mojom::WebViewPromptKind::kFileDangerous:
    case mojom::WebViewPromptKind::kBluetoothPin:
    case mojom::WebViewPromptKind::kBluetoothConfirm:
    case mojom::WebViewPromptKind::kResendForm:
      return true;
    case mojom::WebViewPromptKind::kFileInsecure:
    case mojom::WebViewPromptKind::kClientCertificate:
    case mojom::WebViewPromptKind::kExtensionPermissions:
    case mojom::WebViewPromptKind::kExtensionInstall:
    case mojom::WebViewPromptKind::kExtensionReEnable:
    case mojom::WebViewPromptKind::kUnresponsive:
      return false;
  }
  NOTREACHED();
}

// The guests' camera and microphone. See SetMediaAccess.
MediaAccess* g_media_access = nullptr;

MediaAccess& Media() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(g_media_access);
  return *g_media_access;
}

// Opens DevTools. See SetInspect.
const InspectCallback& Inspector() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(!InspectSlot().is_null());
  return InspectSlot();
}

// Prints. See SetPrint.
const PrintCallback& Printer() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(!PrintSlot().is_null());
  return PrintSlot();
}

// Adds a word to a dictionary. See SetAddToDictionary.
const AddToDictionaryCallback& DictionaryAdder() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(!AddToDictionarySlot().is_null());
  return AddToDictionarySlot();
}

// Finds a menu's extension items. See SetExtensionMenus.
const ExtensionMenusCallback& ExtensionMenus() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(!ExtensionMenusSlot().is_null());
  return ExtensionMenusSlot();
}

// Tells the agent seats of the person's key. See SetPersonKeyed.
const PersonKeyedCallback& PersonKeyed() {
  // //chrome sets it in StartDesk, with the agent seats.
  CHECK(!PersonKeyedSlot().is_null());
  return PersonKeyedSlot();
}

// Draws a page's popups or stops. See SetUnseenChanged.
const UnseenChangedCallback& UnseenChanged() {
  // //chrome sets it in StartAgentInput, with PersonKeyed.
  CHECK(!UnseenChangedSlot().is_null());
  return UnseenChangedSlot();
}

// Finds an extension's key. See SetExtensionKeys.
const ExtensionKeysCallback& ExtensionKeys() {
  // //chrome sets it in StartDesk, with the window host.
  CHECK(!ExtensionKeysSlot().is_null());
  return ExtensionKeysSlot();
}

// Serves WebViewGuestHost for one document.
//
// A DocumentService because requests are scoped to the asking document: the
// placeholder must be its child, and a navigation ends its claim.
//
// Also a WebContentsObserver because CreateGuest (sent over the browser
// interface broker) can arrive before the placeholder frame or its
// about:blank commit (sent over the frame's channel). The request waits for
// both instead of being dropped. See PlaceholderStage::kCommitting.
class WebViewGuestHost final
    : public content::DocumentService<mojom::WebViewGuestHost>,
      public content::WebContentsObserver {
 public:
  WebViewGuestHost(content::RenderFrameHost& frame,
                   mojo::PendingReceiver<mojom::WebViewGuestHost> receiver,
                   GuestCreatedCallback created,
                   WebViewEmbedder embedder,
                   MayCallback may,
                   base::SelfDeletingPassKey key)
      : DocumentService(frame, std::move(receiver), key),
        WebContentsObserver(content::WebContents::FromRenderFrameHost(&frame)),
        created_(std::move(created)),
        embedder_(embedder),
        may_(std::move(may)) {}

 private:
  ~WebViewGuestHost() override = default;

  // A CreateGuest whose placeholder is not ready yet.
  //
  // Holds the bad-message callback. It can only be taken during dispatch, and
  // the parent check runs later, once the frame exists.
  struct WaitingRequest {
    blink::LocalFrameToken placeholder_frame;
    mojo::PendingReceiver<mojom::WebViewGuest> guest;
    mojo::PendingRemote<mojom::WebViewGuestClient> client;
    std::optional<std::string> window;
    bool rendered;
    bool extension_popup;
    bool private_browsing;
    std::string profile;
    std::optional<WebViewPartition> partition;
    mojo::ReportBadMessageCallback report_bad_message;
  };

  // mojom::WebViewGuestHost:
  void CreateGuest(const blink::LocalFrameToken& placeholder_frame,
                   mojo::PendingReceiver<mojom::WebViewGuest> guest,
                   mojo::PendingRemote<mojom::WebViewGuestClient> client,
                   const std::optional<std::string>& window,
                   bool rendered,
                   bool extension_popup,
                   bool private_browsing,
                   const std::string& profile,
                   const std::string& partition) override {
    // An app's markup, not a bad message: the element sends the attributes
    // as written. The pipes drop, as for an unknown `window`. Refused here and
    // not in the renderer, which a compromised app's page controls.
    if (embedder_ == WebViewEmbedder::kApp &&
        (window.has_value() || extension_popup || !profile.empty())) {
      LOG(WARNING) << "domicile: an app's <webview> asked for "
                   << (window.has_value() ? "a browser window"
                       : extension_popup  ? "an extension's popup"
                                          : "a browser profile")
                   << ", which only the shell shows; it shows nothing.";
      return;
    }
    if (extension_popup && !may_.Run(wire::Permission::kExtensions)) {
      return;
    }
    // A shell's markup, not a bad message, as above.
    const base::expected<std::optional<WebViewPartition>, std::string> parsed =
        ParseWebViewPartition(partition);
    if (!parsed.has_value()) {
      LOG(WARNING) << "domicile: a <webview> named partition \"" << partition
                   << "\", which it may not: " << parsed.error()
                   << "; it shows nothing.";
      return;
    }
    // An app's pages are in its own storage, whatever it names.
    const std::optional<WebViewPartition> storage =
        embedder_ == WebViewEmbedder::kApp
            ? AppsWebViewPartition(
                  render_frame_host().GetLastCommittedOrigin().host(), *parsed)
            : *parsed;

    content::RenderFrameHost* placeholder = FindPlaceholder(placeholder_frame);

    // A document may only claim a guest for its own child frame.
    //
    // Uses DocumentService's ReportBadMessageAndDeleteThis, as its header
    // asks, which resets the receiver before deleting.
    if (placeholder != nullptr &&
        placeholder->GetParent() != &render_frame_host()) {
      ReportBadMessageAndDeleteThis(kNotItsOwnFrame);
      return;
    }

    const GURL committed =
        placeholder == nullptr ? GURL() : placeholder->GetLastCommittedURL();
    switch (StageOf(placeholder != nullptr, committed)) {
      case PlaceholderStage::kAbsent:
      case PlaceholderStage::kCommitting:
        // At most one request waits per pipe; the element sends only one.
        if (waiting_.has_value()) {
          ReportBadMessageAndDeleteThis(kOneGuest);
          return;
        }
        // Distinguishes a waiting guest in logs.
        LOG(INFO) << "domicile: a <webview> asked for a guest before its frame "
                     "or its frame's first page arrived; waiting for it.";
        waiting_ = WaitingRequest{placeholder_frame,
                                  std::move(guest),
                                  std::move(client),
                                  window,
                                  rendered,
                                  extension_popup,
                                  private_browsing,
                                  profile,
                                  storage,
                                  mojo::GetBadMessageCallback()};
        return;
      case PlaceholderStage::kReady:
        Give(*placeholder, std::move(guest), std::move(client), window,
             rendered, extension_popup, private_browsing, profile, storage);
        return;
    }
  }

  // content::WebContentsObserver:
  //
  // The retry is posted because this runs inside FrameTree::AddFrame, before
  // the frame is fully added.
  void RenderFrameCreated(content::RenderFrameHost* frame) override {
    RetryIfWaitingFor(*frame);
  }

  // Retries on the placeholder's about:blank commit. Posted because this runs
  // inside Navigator::DidNavigate.
  void DidFinishNavigation(
      content::NavigationHandle* navigation_handle) override {
    if (navigation_handle->HasCommitted()) {
      RetryIfWaitingFor(*navigation_handle->GetRenderFrameHost());
    }
  }

  // Runs the waiting request again, in a task, if `frame` is its placeholder.
  void RetryIfWaitingFor(content::RenderFrameHost& frame) {
    if (!waiting_.has_value() ||
        frame.GetFrameToken() != waiting_->placeholder_frame) {
      return;
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&WebViewGuestHost::CreateWaitingGuest,
                       weak_factory_.GetWeakPtr(), std::move(*waiting_)));
    waiting_.reset();
  }

  // The rest of CreateGuest, for a request that waited.
  void CreateWaitingGuest(WaitingRequest request) {
    content::RenderFrameHost* placeholder =
        FindPlaceholder(request.placeholder_frame);

    // The <webview> was removed meanwhile. This is a race, not a bad message,
    // so just drop the pipes.
    if (placeholder == nullptr) {
      LOG(WARNING) << "domicile: the frame a <webview> asked a guest for is "
                      "already gone.";
      return;
    }

    // Same check as CreateGuest, using the callback saved during dispatch.
    if (placeholder->GetParent() != &render_frame_host()) {
      std::move(request.report_bad_message).Run(kNotItsOwnFrame);
      ResetAndDeleteThis();
      return;
    }

    switch (StageOf(/*frame_exists=*/true,
                    placeholder->GetLastCommittedURL())) {
      case PlaceholderStage::kAbsent:
        NOTREACHED();
      case PlaceholderStage::kCommitting:
        // The frame exists but has not committed; wait for
        // DidFinishNavigation.
        if (waiting_.has_value()) {
          std::move(request.report_bad_message).Run(kOneGuest);
          ResetAndDeleteThis();
          return;
        }
        waiting_ = std::move(request);
        return;
      case PlaceholderStage::kReady:
        Give(*placeholder, std::move(request.guest), std::move(request.client),
             request.window, request.rendered, request.extension_popup,
             request.private_browsing, request.profile, request.partition);
        return;
    }
  }

  // Makes a new page behind placeholder `placeholder_frame` once its
  // context is ready (WhenContextReady), as Give would have.
  void CreateNew(const blink::LocalFrameToken& placeholder_frame,
                 mojo::PendingReceiver<mojom::WebViewGuest> guest,
                 mojo::PendingRemote<mojom::WebViewGuestClient> client,
                 bool extension_popup,
                 bool private_browsing,
                 const std::string& profile,
                 const std::optional<WebViewPartition>& partition) {
    content::RenderFrameHost* placeholder = FindPlaceholder(placeholder_frame);
    // The <webview> was removed while its profile loaded: a race, so the
    // pipes just drop.
    if (placeholder == nullptr) {
      LOG(WARNING) << "domicile: the frame a <webview> asked a guest for went "
                      "while its browser profile loaded.";
      return;
    }
    WebViewGuest::CreateAndAttach(render_frame_host(), *placeholder,
                                  std::move(guest), std::move(client),
                                  extension_popup, private_browsing, profile,
                                  partition, embedder_, may_, created_);
  }

  // Puts a page behind `placeholder`: the browser window `window` names, or a
  // new page owned by this document (an extension's action popup when
  // `extension_popup` is set, in ContextFor's context for `private_browsing`
  // and `profile`, in `partition` when there is one).
  //
  // An unknown `window` is expected: it may close before the shell hears. The
  // pipes drop and a warning is logged.
  void Give(content::RenderFrameHost& placeholder,
            mojo::PendingReceiver<mojom::WebViewGuest> guest,
            mojo::PendingRemote<mojom::WebViewGuestClient> client,
            const std::optional<std::string>& window,
            bool rendered,
            bool extension_popup,
            bool private_browsing,
            const std::string& profile,
            const std::optional<WebViewPartition>& partition) {
    if (!window.has_value()) {
      // A profile still loading would block the UI thread on the disk, so the
      // page waits for it instead.
      Host().WhenContextReady(
          *render_frame_host().GetBrowserContext(), private_browsing, profile,
          base::BindOnce(&WebViewGuestHost::CreateNew,
                         weak_factory_.GetWeakPtr(),
                         placeholder.GetFrameToken(), std::move(guest),
                         std::move(client), extension_popup, private_browsing,
                         profile, partition));
      return;
    }
    WebViewGuest* shown =
        Host().Find(*render_frame_host().GetBrowserContext(), *window);
    if (shown == nullptr) {
      LOG(WARNING) << "domicile: a <webview> named browser window \""
                   << *window << "\", which is not open; it shows nothing.";
      return;
    }
    if (!rendered && !shown->IsAttached() &&
        shown->contents().GetController().NeedsReload()) {
      mojo::Remote<mojom::WebViewGuestClient>(std::move(client))
          ->Replaced(/*unloaded=*/true);
      return;
    }
    shown->AttachToElement(render_frame_host(), placeholder, std::move(guest),
                           std::move(client), may_);
  }

  // The frame `placeholder_frame` names, or null if the browser has none.
  //
  // The placeholder is never navigated, so it is always in the asking
  // document's process.
  content::RenderFrameHost* FindPlaceholder(
      const blink::LocalFrameToken& placeholder_frame) {
    return content::RenderFrameHost::FromFrameToken(
        content::GlobalRenderFrameHostToken(
            render_frame_host().GetProcess()->GetID(), placeholder_frame));
  }

  // Lives no longer than the element's pipe. See
  // HTMLWebViewElement::RequestGuest.
  std::optional<WaitingRequest> waiting_;

  // The embedder's helpers, for every guest this document makes.
  const GuestCreatedCallback created_;

  // Whose document this serves. See WebViewEmbedder.
  const WebViewEmbedder embedder_;

  // What it may do.
  const MayCallback may_;

  base::WeakPtrFactory<WebViewGuestHost> weak_factory_{this};
};

// Maps Chromium's security level to the wire enum.
//
// A switch with no default, not a cast, so an upstream renumbering or new
// level breaks the build. SECURITY_LEVEL_COUNT is the enum bound, listed only
// to keep the switch exhaustive.
mojom::WebViewSecurity AsWebViewSecurity(security_state::SecurityLevel level) {
  switch (level) {
    case security_state::NONE:
      return mojom::WebViewSecurity::kNeutral;
    case security_state::SECURE:
      return mojom::WebViewSecurity::kSecure;
    case security_state::WARNING:
      return mojom::WebViewSecurity::kWarning;
    case security_state::DANGEROUS:
      return mojom::WebViewSecurity::kDangerous;
    case security_state::SECURITY_LEVEL_COUNT:
      NOTREACHED();
  }
}

// How long the pointer rests before a tooltip shows: Chrome's on Aura
// (TooltipController's delay). The renderer reports a title at once.
constexpr base::TimeDelta kTooltipDelay = base::Milliseconds(500);

// User data key linking a guest's WebContents to it, for FromWebContents.
constexpr char kGuestUserDataKey[] = "domicile_web_view_guest";

// Holds a weak pointer because the WebContents does not own the guest.
class GuestLink : public base::SupportsUserData::Data {
 public:
  explicit GuestLink(base::WeakPtr<WebViewGuest> guest)
      : guest_(std::move(guest)) {}

  WebViewGuest* guest() const { return guest_.get(); }

 private:
  base::WeakPtr<WebViewGuest> guest_;
};

// Maps Blink's modes to the picker's. No default, so a new Blink mode breaks
// the build.
mojom::WebViewFileChooserMode AsWebViewFileChooserMode(
    blink::mojom::FileChooserParams::Mode mode) {
  switch (mode) {
    case blink::mojom::FileChooserParams::Mode::kOpen:
      return mojom::WebViewFileChooserMode::kOpen;
    case blink::mojom::FileChooserParams::Mode::kOpenMultiple:
      return mojom::WebViewFileChooserMode::kOpenMultiple;
    case blink::mojom::FileChooserParams::Mode::kUploadFolder:
      return mojom::WebViewFileChooserMode::kUploadFolder;
    case blink::mojom::FileChooserParams::Mode::kOpenDirectory:
      return mojom::WebViewFileChooserMode::kOpenFolder;
    case blink::mojom::FileChooserParams::Mode::kSave:
      return mojom::WebViewFileChooserMode::kSave;
  }
}

// Resolves the shell's answer to absolute paths, or nothing if it does not fit
// `mode`. The element validates first, so a mismatch is a bad message.
std::optional<std::vector<base::FilePath>> ChosenPaths(
    mojom::WebViewFileChooserMode mode,
    const std::vector<std::string>& paths) {
  if (!IsAnswerFor(mode, paths.size())) {
    return std::nullopt;
  }
  const base::FilePath home = base::GetHomeDir();
  std::vector<base::FilePath> chosen;
  for (const std::string& path : paths) {
    std::optional<base::FilePath> resolved = ResolvedPath(home, path);
    if (!resolved.has_value()) {
      return std::nullopt;
    }
    chosen.push_back(*resolved);
  }
  return chosen;
}

constexpr char kNotAnAnswer[] =
    "domicile: a <webview> answered a file chooser with paths it was not "
    "asked for.";

std::vector<blink::mojom::FileChooserFileInfoPtr> AsFileInfos(
    const std::vector<base::FilePath>& paths) {
  std::vector<blink::mojom::FileChooserFileInfoPtr> files;
  for (const base::FilePath& path : paths) {
    files.push_back(blink::mojom::FileChooserFileInfo::NewNativeFile(
        blink::mojom::NativeFileInfo::New(path, std::u16string(),
                                          std::vector<std::u16string>())));
  }
  return files;
}

// Lists every file under `folder` for a folder upload. Blocking; run on the
// thread pool.
std::vector<base::FilePath> FilesUnder(const base::FilePath& folder) {
  std::vector<base::FilePath> files;
  base::FileEnumerator walk(folder, /*recursive=*/true,
                            base::FileEnumerator::FILES);
  for (base::FilePath file = walk.Next(); !file.empty(); file = walk.Next()) {
    files.push_back(file);
  }
  return files;
}

void FolderRead(scoped_refptr<content::FileSelectListener> listener,
                const base::FilePath& folder,
                std::vector<base::FilePath> files) {
  listener->FileSelected(AsFileInfos(files), folder,
                         blink::mojom::FileChooserParams::Mode::kUploadFolder);
}

// Passes the shell's answer for `<input type="file">` to content.
//
// A free function, not a method, because content requires every listener to
// be answered once, even after the guest is gone.
//
// `picked` gets the folder the files are from.
void FilesChosen(scoped_refptr<content::FileSelectListener> listener,
                 blink::mojom::FileChooserParams::Mode mode,
                 base::OnceCallback<void(const base::FilePath&)> picked,
                 const std::optional<std::vector<std::string>>& paths) {
  if (!paths.has_value()) {
    listener->FileSelectionCanceled();
    return;
  }
  std::optional<std::vector<base::FilePath>> chosen =
      ChosenPaths(AsWebViewFileChooserMode(mode), *paths);
  if (!chosen.has_value()) {
    mojo::ReportBadMessage(kNotAnAnswer);
    listener->FileSelectionCanceled();
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s file chooser was answered with "
            << chosen->size() << " path(s).";
  std::move(picked).Run(PickedFolder(AsWebViewFileChooserMode(mode), *chosen));
  if (mode == blink::mojom::FileChooserParams::Mode::kUploadFolder) {
    const base::FilePath folder = chosen->front();
    base::ThreadPool::PostTaskAndReplyWithResult(
        FROM_HERE, {base::MayBlock()}, base::BindOnce(&FilesUnder, folder),
        base::BindOnce(&FolderRead, std::move(listener), folder));
    return;
  }
  listener->FileSelected(AsFileInfos(*chosen), base::FilePath(), mode);
}

// Passes the shell's download location to //chrome.
void DownloadPathChosen(
    base::OnceCallback<void(std::optional<base::FilePath>)> chosen,
    const std::optional<std::vector<std::string>>& paths) {
  if (!paths.has_value()) {
    std::move(chosen).Run(std::nullopt);
    return;
  }
  std::optional<std::vector<base::FilePath>> resolved =
      ChosenPaths(mojom::WebViewFileChooserMode::kSave, *paths);
  if (!resolved.has_value()) {
    mojo::ReportBadMessage(kNotAnAnswer);
    std::move(chosen).Run(std::nullopt);
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s download was given somewhere to go.";
  std::move(chosen).Run(resolved->front());
}

// Passes the shell's answer back to a browser dialog. See
// WebViewGuest::ChooseFiles.
void DialogFilesChosen(
    mojom::WebViewFileChooserMode mode,
    base::OnceCallback<void(std::optional<std::vector<base::FilePath>>)> chosen,
    const std::optional<std::vector<std::string>>& paths) {
  if (!paths.has_value()) {
    std::move(chosen).Run(std::nullopt);
    return;
  }
  std::optional<std::vector<base::FilePath>> resolved =
      ChosenPaths(mode, *paths);
  if (!resolved.has_value()) {
    mojo::ReportBadMessage(kNotAnAnswer);
  }
  std::move(chosen).Run(std::move(resolved));
}

// Gives a page the files its shell chose, or none: a page can send them
// anywhere, and what it saves can replace them, so the shell must be allowed
// the user's files itself.
void FilesTheShellMayName(
    const MayCallback& may,
    base::OnceCallback<void(const std::optional<std::vector<std::string>>&)>
        answered,
    const std::optional<std::vector<std::string>>& paths) {
  std::move(answered).Run(paths.has_value() && may.Run(wire::Permission::kFiles)
                              ? paths
                              : std::nullopt);
}

// Gives a page the files the user picked on Domicile's own screen, or none.
// Checked here: what `answered` does with paths that don't fit is report a bad
// message, and no message brought these.
void FilesTheUserPicked(
    mojom::WebViewFileChooserMode mode,
    base::OnceCallback<void(const std::optional<std::vector<std::string>>&)>
        answered,
    const std::optional<std::vector<std::string>>& paths) {
  if (paths.has_value() && !ChosenPaths(mode, *paths).has_value()) {
    LOG(ERROR) << "domicile: Domicile's own screen picked files a page did not "
                  "ask for; it gets none.";
    std::move(answered).Run(std::nullopt);
    return;
  }
  std::move(answered).Run(paths);
}

}  // namespace

// static
void WebViewGuest::CreateAndAttach(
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
    const GuestCreatedCallback& created) {
  std::unique_ptr<WebViewGuest> guest = base::WrapUnique(new WebViewGuest(
      owner, std::move(receiver), std::move(client), extension_popup));
  guest->embedder_ = embedder;
  guest->may_ = std::move(may);
  guest->owned_guest_contents_ = guest->MakeContents(
      ParamsFor(*owner.GetBrowserContext(), private_browsing, profile,
                partition),
      created);


  // Asynchronous: beforeunload handlers must run first, and a cross-process
  // placeholder is replaced. The callback gets the frame that is safe to
  // swap, which may differ from `placeholder`.
  placeholder.PrepareForInnerWebContentsAttach(
      base::BindOnce(&WebViewGuest::Attach, std::move(guest)));
}

// static
void WebViewGuest::Attach(std::unique_ptr<WebViewGuest> guest,
                          content::RenderFrameHost* outer_contents_frame) {
  // Null if beforeunload refused or the frame was detached. Returning destroys
  // `guest` and its WebContents, which EndPage may have destroyed already.
  if (outer_contents_frame == nullptr || !guest->owned_guest_contents_) {
    return;
  }

  // Use the frame's WebContents, which AttachInnerWebContents CHECKs. The
  // owner document may have navigated during the attach.
  content::WebContents* owner =
      content::WebContents::FromRenderFrameHost(outer_contents_frame);
  CHECK(owner);

  std::unique_ptr<content::WebContents> contents =
      std::move(guest->owned_guest_contents_);

  // As in GuestViewBase, the outer WebContents takes the inner one and this
  // object deletes itself in WebContentsDestroyed.
  guest->self_owned_ = true;
  guest.release();

  // `is_full_page` true would focus the guest and CHECK that the outer
  // WebContents has only one inner one, which fails with two browser windows.
  // The shell moves focus itself with `view.focus()`.
  owner->AttachInnerWebContents(std::move(contents), outer_contents_frame,
                                /*is_full_page=*/false);

  // Helps diagnose a blank <webview>. engine-diagnostics.sh greps for the
  // `domicile:` prefix.
  LOG(INFO) << "domicile: attached a guest to a <webview>.";
}

// static
std::unique_ptr<WebViewGuest> WebViewGuest::MakeWindow(
    content::WebContents& shell,
    const std::string& window_id,
    std::optional<int> popup_window,
    bool private_browsing,
    const std::string& profile,
    const std::optional<WebViewPartition>& partition,
    const GuestCreatedCallback& created) {
  std::unique_ptr<WebViewGuest> guest =
      base::WrapUnique(new WebViewGuest(shell, window_id, popup_window));
  content::WebContents::CreateParams params = ParamsFor(
      *shell.GetBrowserContext(), private_browsing, profile, partition);
  // Hidden (and throttled) like a background tab until AttachWindowTo shows
  // it.
  params.initially_hidden = true;
  guest->owned_guest_contents_ =
      guest->MakeContents(std::move(params), created);
  LOG(INFO) << "domicile: opened browser window " << window_id << ".";
  return guest;
}

// static
std::unique_ptr<content::WebContents> WebViewGuest::MakeOpenedWindow(
    content::WebContents& shell,
    const std::string& window_id,
    const content::WebContents::CreateParams& params,
    const GuestCreatedCallback& created) {
  auto* guest = new WebViewGuest(shell, window_id, std::nullopt);
  content::WebContents::CreateParams opened = params;
  // Hidden until AttachWindowTo, as in MakeWindow, whatever the page asked.
  opened.initially_hidden = true;
  std::unique_ptr<content::WebContents> contents =
      guest->MakeContents(std::move(opened), created);
  // Deleted with its page in WebContentsDestroyed until AdoptOpenedWindow.
  guest->self_owned_ = true;
  // The window guard greps for this.
  LOG(INFO) << "domicile: made browser window " << window_id
            << " for a page's new window.";
  return contents;
}

// static
std::unique_ptr<WebViewGuest> WebViewGuest::AdoptOpenedWindow(
    std::unique_ptr<content::WebContents> contents) {
  WebViewGuest* guest = FromWebContents(contents.get());
  // Content shows only windows CreateNewGuestWindow made.
  CHECK(guest);
  CHECK(guest->self_owned_);
  guest->self_owned_ = false;
  guest->owned_guest_contents_ = std::move(contents);
  LOG(INFO) << "domicile: opened browser window " << guest->window_id()
            << " for a page's new window.";
  return base::WrapUnique(guest);
}

std::unique_ptr<content::WebContents> WebViewGuest::MakeContents(
    content::WebContents::CreateParams params,
    const GuestCreatedCallback& created) {
  // `guest_delegate` makes this a guest. Content asks it for the owner during
  // construction, so the owner is set in this object's constructor.
  //
  // A page with no guest SiteInstance uses the default partition of its
  // context, the user's cookies unless the guest is private. See the class
  // comment and ParamsFor.
  content::BrowserContext* context = params.browser_context;
  // The shell is never private, so an off-the-record page is a private
  // profile's, whether asked for or opened by one.
  if (context->IsOffTheRecord()) {
    private_context_ = context;
    Host().PrivatePageOpened(*context);
  }
  params.guest_delegate = this;
  std::unique_ptr<content::WebContents> contents =
      content::WebContents::Create(params);

  guest_contents_ = contents.get();
  // Chrome's zoom modes, for chrome.tabs.setZoomSettings. The PDF viewer
  // zooms its own page in manual mode. Before SetDelegate: from then on
  // NavigationStateChanged reports the zoom, and a page can change state
  // before `created` returns: a DevTools client auto-attached to new pages
  // attaches in it, and attaching to a page on its initial empty document
  // calls DidAccessInitialMainDocument, a URL change.
  zoom::ZoomController::CreateForWebContents(guest_contents_);
  zoom_observation_.Observe(
      zoom::ZoomController::FromWebContents(guest_contents_));
  contents->SetUserData(
      kGuestUserDataKey,
      std::make_unique<GuestLink>(weak_factory_.GetWeakPtr()));
  Observe(guest_contents_);
  guest_contents_->SetDelegate(this);
  UnfocusedWebViews::Get().Track(
      this, guest_contents_->GetPrimaryMainFrame()->GetGlobalId(),
      OwnerGuest());

  // After SetDelegate, which some helpers need, and before the first
  // navigation, which some record.
  created.Run(*guest_contents_);

  settings_observation_.Observe(
      permissions::PermissionsClient::Get()->GetSettingsMap(context));
  download_manager_observation_.Observe(context->GetDownloadManager());

  // The shield's: the page's ad blocking and its count.
  PagePrivacy::CreateForWebContents(guest_contents_);
  PagePrivacy::FromWebContents(guest_contents_)
      ->OnChanged(base::BindRepeating(&WebViewGuest::ReportSitePrivacy,
                                      weak_factory_.GetWeakPtr()));
  return contents;
}

void WebViewGuest::AttachToElement(
    content::RenderFrameHost& owner,
    content::RenderFrameHost& placeholder,
    mojo::PendingReceiver<mojom::WebViewGuest> receiver,
    mojo::PendingRemote<mojom::WebViewGuestClient> client,
    MayCallback may) {
  if (ShowIn(owner, placeholder, std::move(client), std::move(may))) {
    receiver_.Bind(std::move(receiver));
  }
}

bool WebViewGuest::AttachToPage(WebViewGuest& holder,
                                content::RenderFrameHost& placeholder) {
  CHECK(is_app_page() && holder.is_app_page());
  mojo::PendingRemote<mojom::WebViewGuestClient> client;
  mojo::PendingReceiver<mojom::WebViewGuestClient> element =
      client.InitWithNewPipeAndPassReceiver();
  // Its asks are the holder's to the shell, which may do what it may there.
  if (!ShowIn(*placeholder.GetParent(), placeholder, std::move(client),
              base::BindRepeating(
                  [](base::WeakPtr<WebViewGuest> holder,
                     const PermissionUse& use) {
                    return holder && holder->may_.Run(use);
                  },
                  holder.GetWeakPtr()))) {
    return false;
  }
  mojo::MakeSelfOwnedReceiver(
      std::make_unique<WebViewInPage>(
          holder.GetWeakPtr(), GetWeakPtr(), placeholder.GetFrameTreeNodeId(),
          base::BindOnce(&WebViewGuest::ElementGone, GetWeakPtr())),
      std::move(element));
  return true;
}

bool WebViewGuest::ShowIn(content::RenderFrameHost& owner,
                          content::RenderFrameHost& placeholder,
                          mojo::PendingRemote<mojom::WebViewGuestClient> client,
                          MayCallback may) {
  CHECK(!window_id_.empty());

  // A window shows in one frame at a time; a second element shows nothing.
  if (IsAttached()) {
    LOG(WARNING) << "domicile: a <webview> named browser window " << window_id_
                 << ", which another <webview> is already showing; it shows "
                    "nothing.";
    return false;
  }

  // Replace any binding from an element that has gone.
  element_picker_.reset();
  page_places_.reset();
  owner_rfh_id_ = owner.GetGlobalId();
  receiver_.reset();
  may_ = std::move(may);
  client_.reset();
  client_.Bind(std::move(client));
  client_.set_disconnect_handler(
      base::BindOnce(&WebViewGuest::ElementGone, base::Unretained(this)));

  attaching_ = true;
  // As in CreateAndAttach, the given frame may not be safe to swap.
  placeholder.PrepareForInnerWebContentsAttach(base::BindOnce(
      &WebViewGuest::AttachWindowTo, weak_factory_.GetWeakPtr()));
  return true;
}

void WebViewGuest::AttachWindowTo(
    content::RenderFrameHost* outer_contents_frame) {
  attaching_ = false;
  // Refused, as in Attach. The window survives and an element can ask again.
  if (outer_contents_frame == nullptr) {
    ElementGone();
    return;
  }

  content::WebContents* owner =
      content::WebContents::FromRenderFrameHost(outer_contents_frame);
  CHECK(owner);
  owner_contents_ = owner->GetWeakPtr();

  // Unowned, so when the frame goes content detaches the page and keeps it
  // alive (WebContentsTreeNode::OnFrameTreeNodeDestroyed). The fork's patch
  // for kAttachUnownedInnerWebContents provides this API.
  owner->AttachUnownedInnerWebContents(
      content::UnownedInnerWebContentsClient::GetPassKey(), guest_contents_,
      outer_contents_frame);
  guest_contents_->WasShown();

  // Guards read this line to tell a reshown window from a recreated page.
  // engine-diagnostics.sh greps for the `domicile:` prefix.
  LOG(INFO) << "domicile: attached browser window " << window_id_
            << " to a <webview>.";

  ReportEverything();

  if (asked_before_shown_.has_value()) {
    std::vector<base::OnceClosure> asked = *std::move(asked_before_shown_);
    asked_before_shown_.reset();
    for (base::OnceClosure& ask : asked) {
      std::move(ask).Run();
    }
  }
}

void WebViewGuest::AskOnceShown(base::OnceClosure ask) {
  if (asked_before_shown_.has_value()) {
    asked_before_shown_->push_back(std::move(ask));
  } else {
    std::move(ask).Run();
  }
}

void WebViewGuest::StopWaitingToBeShown() {
  // Taken first: each answers as it is dropped, and the page may ask again.
  const auto dropped = std::exchange(asked_before_shown_, std::nullopt);
}

bool WebViewGuest::IsAttached() const {
  return attaching_ || guest_contents_->GetOuterWebContents() != nullptr;
}

bool WebViewGuest::IsShown() const {
  content::WebContents* outer = guest_contents_->GetOuterWebContents();
  return attaching_ ||
         (outer != nullptr &&
          (guest_contents_->GetVisibility() != content::Visibility::HIDDEN ||
           outer->GetVisibility() == content::Visibility::HIDDEN));
}

void WebViewGuest::ElementGone() {
  receiver_.reset();
  element_picker_.reset();
  page_places_.reset();
  Unclient();
  // The find bar belonged to the element.
  find_text_.clear();
  guest_contents_->WasHidden();
  LOG(INFO) << "domicile: browser window " << window_id_
            << " is shown by no <webview>.";
}

void WebViewGuest::Unclient() {
  client_.reset();
  std::ignore = client_.BindNewPipeAndPassReceiver();
}

void WebViewGuest::ReportEverything() {
  reported_can_go_back_ = false;
  reported_can_go_forward_ = false;
  reported_loading_ = false;
  reported_load_progress_ = 0.0;
  reported_url_ = GURL();
  reported_security_ = mojom::WebViewSecurity::kNeutral;
  reported_find_matches_ = 0;
  reported_find_active_match_ = 0;
  // The new element starts over no link; the next pointer move reports one.
  reported_target_url_ = GURL();
  // And no tooltip.
  reported_tooltip_.clear();
  pointer_inside_ = false;

  ReportHistory();
  ReportPage();
  ReportLoading(guest_contents_->ShouldShowLoadingUI());
  ReportLoadProgress(guest_contents_->GetLoadProgress());
  // Bypasses ReportZoom, which would also notify chrome.tabs of an unchanged
  // zoom.
  if (!blink::ZoomValuesEqual(reported_zoom_, 1.0)) {
    client_->ZoomChanged(reported_zoom_);
  }
  if (!reported_favicon_.is_empty()) {
    client_->FaviconChanged(reported_favicon_);
  }
  if (!reported_description_.empty()) {
    client_->DescriptionChanged(reported_description_);
  }
  if (content_size_.has_value()) {
    client_->ContentSizeChanged(content_size_->width(),
                                content_size_->height());
  }
  if (page_fullscreen_) {
    client_->PageFullscreenChanged(true);
  }
  if (KeepsScreensOn()) {
    client_->WakeLockChanged(true);
  }
  reported_playing_ = false;
  reported_muted_ = false;
  ReportSound();
  reported_site_permissions_.clear();
  ReportSitePermissions();
  reported_site_privacy_.reset();
  ReportSitePrivacy();
  reported_render_process_ = mojom::WebViewRenderProcess::kRunning;
  reported_exit_code_ = 0;
  ReportRenderProcess();
  if (reported_page_failure_) {
    client_->PageFailureChanged(reported_page_failure_.Clone());
  }
}

WebViewGuest::WebViewGuest(
    content::RenderFrameHost& owner,
    mojo::PendingReceiver<mojom::WebViewGuest> receiver,
    mojo::PendingRemote<mojom::WebViewGuestClient> client,
    bool extension_popup)
    : owner_rfh_id_(owner.GetGlobalId()),
      extension_popup_(extension_popup),
      receiver_(this, std::move(receiver)),
      client_(std::move(client)) {}

WebViewGuest::WebViewGuest(content::WebContents& shell,
                           const std::string& window_id,
                           std::optional<int> popup_window)
    : owner_rfh_id_(shell.GetPrimaryMainFrame()->GetGlobalId()),
      popup_window_(popup_window),
      extension_popup_(false),
      window_id_(window_id),
      owner_contents_(shell.GetWeakPtr()),
      receiver_(this) {
  // No element yet; see Unclient and AskOnceShown.
  Unclient();
  asked_before_shown_.emplace();
}

// Destroys a browser window's WebContents first, while members still exist for
// content's teardown callbacks. Member order would destroy it last.
WebViewGuest::~WebViewGuest() {
  owned_guest_contents_.reset();
  // A guest whose page outlives it, or never had one.
  UnfocusedWebViews::Get().Untrack(this);
}

// static
void WebViewGuest::SetBrowserWindowHost(BrowserWindowHost* host) {
  CHECK(!g_browser_window_host);
  g_browser_window_host = host;
}

// static
void WebViewGuest::SetInspect(InspectCallback inspect) {
  CHECK(InspectSlot().is_null());
  InspectSlot() = std::move(inspect);
}

// static
void WebViewGuest::SetPrint(PrintCallback print) {
  CHECK(PrintSlot().is_null());
  PrintSlot() = std::move(print);
}

// static
void WebViewGuest::SetAddToDictionary(AddToDictionaryCallback add) {
  CHECK(AddToDictionarySlot().is_null());
  AddToDictionarySlot() = std::move(add);
}

// static
void WebViewGuest::SetExtensionMenus(ExtensionMenusCallback menus) {
  CHECK(ExtensionMenusSlot().is_null());
  ExtensionMenusSlot() = std::move(menus);
}

// static
void WebViewGuest::SetExtensionKeywords(ExtensionKeywordsCallback keywords) {
  CHECK(ExtensionKeywordsSlot().is_null());
  ExtensionKeywordsSlot() = std::move(keywords);
}

// static
void WebViewGuest::SetPersonKeyed(PersonKeyedCallback keyed) {
  CHECK(PersonKeyedSlot().is_null());
  PersonKeyedSlot() = std::move(keyed);
}

void WebViewGuest::SetUnseenChanged(UnseenChangedCallback changed) {
  CHECK(UnseenChangedSlot().is_null());
  UnseenChangedSlot() = std::move(changed);
}

void WebViewGuest::SetExtensionKeys(ExtensionKeysCallback keys) {
  CHECK(ExtensionKeysSlot().is_null());
  ExtensionKeysSlot() = std::move(keys);
}

// static
void WebViewGuest::SetAskOwnScreenForFiles(AskOwnScreenForFilesCallback ask) {
  CHECK(AskOwnScreenForFilesSlot().is_null());
  AskOwnScreenForFilesSlot() = std::move(ask);
}

// static
void WebViewGuest::SetAskOwnScreenPrompt(AskOwnScreenPromptCallback ask) {
  CHECK(AskOwnScreenPromptSlot().is_null());
  AskOwnScreenPromptSlot() = std::move(ask);
}

// static
void WebViewGuest::SetAskOwnScreenForDevice(AskOwnScreenForDeviceCallback ask) {
  CHECK(AskOwnScreenForDeviceSlot().is_null());
  AskOwnScreenForDeviceSlot() = std::move(ask);
}

// static
void WebViewGuest::SetAskOwnScreenToOpenLink(
    AskOwnScreenToOpenLinkCallback ask) {
  CHECK(AskOwnScreenToOpenLinkSlot().is_null());
  AskOwnScreenToOpenLinkSlot() = std::move(ask);
}

// static
void WebViewGuest::SetAskOwnScreenToSignIn(AskOwnScreenToSignInCallback ask) {
  CHECK(AskOwnScreenToSignInSlot().is_null());
  AskOwnScreenToSignInSlot() = std::move(ask);
}

// static
void WebViewGuest::SetAskOwnScreenForIdentity(
    AskOwnScreenForIdentityCallback ask) {
  CHECK(AskOwnScreenForIdentitySlot().is_null());
  AskOwnScreenForIdentitySlot() = std::move(ask);
}

// static
void WebViewGuest::SetMediaAccess(MediaAccess* access) {
  CHECK(!g_media_access);
  g_media_access = access;
}

// static
WebViewGuest* WebViewGuest::FromWebContents(content::WebContents* contents) {
  const auto* link =
      static_cast<GuestLink*>(contents->GetUserData(kGuestUserDataKey));
  return link == nullptr ? nullptr : link->guest();
}

// static
WebViewGuest* WebViewGuest::Around(content::WebContents* contents) {
  WebViewGuest* guest = nullptr;
  for (content::WebContents* at = contents; at != nullptr && guest == nullptr;
       at = at->GetOuterWebContents()) {
    guest = FromWebContents(at);
  }
  return guest;
}

void WebViewGuest::ChooseDownloadPath(
    const base::FilePath& suggested_path,
    base::OnceCallback<void(std::optional<base::FilePath>)> chosen) {
  // The page the window has now: a move to another browser profile may have
  // replaced this one since the download started.
  WebViewGuest* shown =
      window_id_.empty()
          ? nullptr
          : Host().Find(*guest_contents_->GetBrowserContext(), window_id_);
  WebViewGuest& asked = shown != nullptr ? *shown : *this;
  // Its window closed. An agent's stays with the agent: the user is not asked
  // about it.
  if (asked.left_its_window_ && !agent_drove_last_) {
    AskThePortalForDownloadPath(suggested_path, std::move(chosen));
    return;
  }
  ++asked.downloads_asking_;
  // Logged before asking; the download guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s download asked the shell where to go.";

  // No accept list: a download may be saved under any name.
  //
  // Wrapped so a pipe closing unanswered still answers //chrome, which holds
  // the download until then.
  asked.AskForFiles(
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin(),
      mojom::WebViewFileChooserMode::kSave, {}, {},
      SuggestedName(suggested_path), StartFolder(suggested_path),
      base::BindOnce(&DownloadPathChosen,
                     std::move(chosen).Then(
                         base::BindOnce(&WebViewGuest::DownloadAnswered,
                                        asked.weak_factory_.GetWeakPtr()))));
}

void WebViewGuest::DownloadAnswered() {
  --downloads_asking_;
  if (closes_once_answered_ && downloads_asking_ == 0 && !left_its_window_) {
    // Posted: the answer can come from the element, which closing tells.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&WebViewGuest::Close, weak_factory_.GetWeakPtr()));
  }
}

void WebViewGuest::LeftItsWindow() {
  left_its_window_ = true;
  StopWaitingToBeShown();
}

int WebViewGuest::ChooseFiles(
    mojom::WebViewFileChooserMode mode,
    const std::vector<std::string>& accept,
    std::vector<mojom::WebViewFileTypePtr> types,
    const base::FilePath& suggested_path,
    base::OnceCallback<void(std::optional<std::vector<base::FilePath>>)>
        chosen) {
  AskForFiles(guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin(),
              mode, accept, std::move(types), SuggestedName(suggested_path),
              StartFolder(suggested_path),
              base::BindOnce(&DialogFilesChosen, mode, std::move(chosen)));
  return last_files_;
}

void WebViewGuest::WithdrawFiles(int id) {
  if (id == last_files_) {
    own_screen_files_.RunAndReset();
  }
}

void WebViewGuest::NoteAgentInput(std::optional<std::string> seat) {
  agent_drove_last_ = true;
  agent_site_.reset();
  own_sign_in_refused_ = false;
  agent_keeps_to_file_ = false;
  agent_seat_driving_ = std::move(seat);
}

void WebViewGuest::KeepAgentOn(url::Origin site) {
  agent_site_ = std::move(site);
}

void WebViewGuest::LetAgentLeave() {
  agent_site_.reset();
}

void WebViewGuest::NotePersonInput() {
  agent_drove_last_ = false;
  agent_site_.reset();
  own_sign_in_refused_ = false;
  agent_keeps_to_file_ = false;
  agent_seat_driving_.reset();
  DropAgentFileRequest();
}

void WebViewGuest::DropAgentFileRequest() {
  if (!agent_file_request_.has_value()) {
    return;
  }
  LOG(INFO) << "domicile: canceled browser window " << window_id_
            << "'s file chooser, which its agent did not answer.";
  agent_file_request_.reset();
  // Posted: canceling calls into the page, which may be handling the input
  // that brought this.
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(std::move(agent_files_answered_), std::nullopt));
}

std::optional<WebViewGuest::AgentFileRequest>
WebViewGuest::agent_file_request() const {
  return agent_file_request_;
}

base::expected<void, std::string> WebViewGuest::AnswerAgentFileRequest(
    std::optional<std::vector<std::string>> paths) {
  if (!agent_file_request_.has_value()) {
    return base::unexpected(base::StrCat(
        {"browser window ", window_id_,
         "'s page is waiting on no file chooser; a click or key that opens "
         "one makes it wait"}));
  }
  if (paths.has_value() &&
      !ChosenPaths(agent_file_request_->mode, *paths).has_value()) {
    return base::unexpected(std::string(
        agent_file_request_->mode == mojom::WebViewFileChooserMode::kOpenMultiple
            ? "the file chooser takes one or more paths, absolute or under "
              "the home, with no \"..\""
            : "the file chooser takes one path, absolute or under the home, "
              "with no \"..\""));
  }
  LOG(INFO) << "domicile: an agent "
            << (paths.has_value() ? "answered" : "canceled")
            << " browser window " << window_id_ << "'s file chooser"
            << (paths.has_value()
                    ? base::StrCat({" with ", base::NumberToString(paths->size()),
                                    " path(s)"})
                    : std::string())
            << ".";
  agent_file_request_.reset();
  std::move(agent_files_answered_).Run(paths);
  return base::ok();
}

void WebViewGuest::AskedBy(MayCallback may) {
  may_ = std::move(may);
}

base::CallbackListSubscription WebViewGuest::AddDialogOpenedCallback(
    base::RepeatingClosure opened) {
  return dialog_opened_.Add(std::move(opened));
}

base::expected<void, std::string> WebViewGuest::AnswerDialogForAgent(
    bool accepted,
    const std::u16string& user_input) {
  if (!dialogs_.shown().has_value()) {
    return base::unexpected(base::StrCat(
        {"browser window ", window_id_, "'s page is waiting on no dialog"}));
  }
  LOG(INFO) << "domicile: an agent " << (accepted ? "accepted" : "dismissed")
            << " browser window " << window_id_ << "'s dialog.";
  // The shell's goes first: the page may open its next one as it is answered.
  // Only its own: another page of the window may have one up.
  WithdrawDialog();
  dialogs_.Answer(accepted, user_input);
  return base::ok();
}

void WebViewGuest::AskForFiles(const url::Origin& origin,
                               mojom::WebViewFileChooserMode mode,
                               std::vector<std::string> accept,
                               std::vector<mojom::WebViewFileTypePtr> types,
                               std::string suggested_name,
                               std::string folder,
                               FilesAnswered answered) {
  // Wrapped so a pipe closing, a guest going away or a newer request
  // replacing this one still answers: the page, or //chrome holding a
  // download, waits for it.
  FilesAnswered once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      std::move(answered), std::nullopt);
  // A sandboxed frame's origin is opaque: named for the site it came from.
  const url::SchemeHostPort& site = origin.GetTupleOrPrecursorTupleIfOpaque();
  ++last_files_;
  if (!agent_drove_last_) {
    // Unretained, here and below: this owns what AskOnceShown holds.
    AskOnceShown(base::BindOnce(&WebViewGuest::AskUserForFiles,
                                base::Unretained(this), site.GetURL(), mode,
                                std::move(accept), std::move(types),
                                std::move(suggested_name), std::move(folder),
                                std::move(once)));
    return;
  }
  // Takes back the last one, which is canceled, as a shell's picker does.
  own_screen_files_.RunAndReset();
  // Logged before holding; the agent file chooser guard greps for it.
  LOG(INFO) << "domicile: an agent's input in browser window " << window_id_
            << " asked for a file; holding it for the agent, not the shell.";
  // A newer request replaces the one held, which is canceled, as a shell's
  // picker does.
  FilesAnswered replaced = std::move(agent_files_answered_);
  agent_file_request_ = AgentFileRequest{
      .origin = site.Serialize(),
      .mode = mode,
      .accept = std::move(accept),
      .suggested_name = std::move(suggested_name),
      .folder = std::move(folder),
  };
  agent_files_answered_ = std::move(once);
  if (replaced) {
    std::move(replaced).Run(std::nullopt);
  }
}

void WebViewGuest::AskUserForFiles(const GURL& origin,
                                   mojom::WebViewFileChooserMode mode,
                                   const std::vector<std::string>& accept,
                                   std::vector<mojom::WebViewFileTypePtr> types,
                                   const std::string& suggested_name,
                                   const std::string& folder,
                                   FilesAnswered answered) {
  // As in AskForFiles.
  own_screen_files_.RunAndReset();
  if (!may_.Run(wire::Permission::kFiles)) {
    LOG(INFO) << "domicile: the shell may not read the user's files; asking "
                 "for the page's on Domicile's own screen.";
    own_screen_files_ = AskOwnScreenForFilesSlot().Run(
        origin, mode, accept, types, suggested_name, folder,
        base::BindOnce(&FilesTheUserPicked, mode, std::move(answered)));
    return;
  }
  client_->FileChooserRequested(
      origin, mode, accept, std::move(types), suggested_name,
      base::GetHomeDir().AsUTF8Unsafe(), folder,
      base::BindOnce(&FilesTheShellMayName, may_, std::move(answered)));
}

void WebViewGuest::AskInTurn(WebViewQuestion question,
                             int asker,
                             ShowQuestion show) {
  turns_.Ask(question, asker,
             base::BindOnce(
                 [](WebViewGuest* guest, ShowQuestion show,
                    base::OnceClosure answered) {
                   std::move(show).Run(guest->element(), std::move(answered));
                 },
                 // Its own turns run it.
                 base::Unretained(this), std::move(show)));
}

bool WebViewGuest::ShellMay(wire::Permission permission) const {
  return may_.Run(permission);
}

PermissionUse WebViewGuest::ReadingThePage() const {
  CHECK(guest_contents_);
  const content::RenderFrameHost& page =
      *guest_contents_->GetPrimaryMainFrame();
  return ReadingFrame(page.GetLastCommittedURL(),
                      page.GetLastCommittedOrigin(), /*is_main_frame=*/true);
}

bool WebViewGuest::MayReadEveryFrame() const {
  CHECK(guest_contents_);
  bool may = true;
  // The page's own frames: the contents hold those of the pages left for the
  // back/forward cache too.
  guest_contents_->GetPrimaryMainFrame()->ForEachRenderFrameHost(
      [this, &may](content::RenderFrameHost* frame) {
        may = may && may_.Run(ReadingFrame(frame->GetLastCommittedURL(),
                                           frame->GetLastCommittedOrigin(),
                                           !frame->GetParent()));
      });
  return may;
}

void WebViewGuest::AskPermission(
    const GURL& origin,
    std::vector<mojom::WebViewPermission> permissions,
    PermissionAnswered answered) {
  // Logged before asking; the permissions guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page asked for a permission; asking "
               "the shell.";
  // Wrapped, as in ChooseFiles: the page waits for an answer, and a pipe
  // closing unanswered must still give one.
  AskOnceShown(base::BindOnce(
      &WebViewGuest::AskInTurn, base::Unretained(this),
      WebViewQuestion::kPermission, asker_,
      base::BindOnce(
          [](const GURL& origin,
             const std::vector<mojom::WebViewPermission>& permissions,
             PermissionAnswered once, mojom::WebViewGuestClient& element,
             base::OnceClosure answered) {
            element.PermissionRequested(
                origin, permissions, std::move(once).Then(std::move(answered)));
          },
          origin, std::move(permissions),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(answered),
                                                      std::nullopt))));
}

void WebViewGuest::WithdrawPermissionRequest() {
  AskOnceShown(base::BindOnce(
      [](WebViewGuest* guest) {
        if (guest->turns_.Withdraw(WebViewQuestion::kPermission,
                                   guest->asker_)) {
          guest->client_->PermissionRequestWithdrawn();
        }
      },
      base::Unretained(this)));
}

void WebViewGuest::AskForDevice(const GURL& origin,
                                const std::string& title,
                                bool multiple,
                                DeviceAnswered answered) {
  // Wrapped, as in AskPermission.
  DeviceAnswered once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      std::move(answered), std::nullopt);
  // The last one was answered or withdrawn.
  own_screen_device_.reset();
  if (!may_.Run(wire::Permission::kAppRequests)) {
    LOG(INFO) << "domicile: a <webview>'s page asked for a device; asking on "
                 "Domicile's own screen.";
    own_screen_device_ =
        AskOwnScreenForDeviceSlot().Run(origin, title, std::move(once));
    return;
  }
  // Logged before asking; the device guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page asked for a device; asking the "
               "shell.";
  waiting_devices_.reset();
  AskInTurn(WebViewQuestion::kDevice, asker_,
            base::BindOnce(
                [](WebViewGuest* guest, const std::string& title, bool multiple,
                   DeviceAnswered once, mojom::WebViewGuestClient& element,
                   base::OnceClosure answered) {
                  element.DeviceRequested(
                      title, multiple,
                      std::move(once).Then(std::move(answered)));
                  if (guest->waiting_devices_.has_value()) {
                    element.DevicesOffered(
                        *std::exchange(guest->waiting_devices_, std::nullopt));
                  }
                },
                // As in AskInTurn.
                base::Unretained(this), title, multiple, std::move(once)));
}

void WebViewGuest::OfferDevices(std::vector<mojom::WebViewDevicePtr> devices) {
  if (own_screen_device_) {
    own_screen_device_->offer.Run(devices);
    return;
  }
  if (turns_.IsUp(WebViewQuestion::kDevice, asker_)) {
    client_->DevicesOffered(std::move(devices));
  } else {
    waiting_devices_ = std::move(devices);
  }
}

void WebViewGuest::WithdrawDeviceRequest() {
  if (own_screen_device_) {
    own_screen_device_.reset();
    return;
  }
  if (turns_.Withdraw(WebViewQuestion::kDevice, asker_)) {
    client_->DeviceRequestWithdrawn();
  }
}

void WebViewGuest::AskToNavigate(const GURL& url,
                                 base::OnceCallback<void(bool)> answered) {
  // Logged before asking; the will-navigate guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page asked to navigate to "
            << url.possibly_invalid_spec() << "; asking the shell.";
  // Wrapped, as in AskPermission: the navigation waits for an answer. A
  // browser window with no element has an unread pipe, so it proceeds.
  //
  // Posted, because a closed pipe drops the callback inside the call, and the
  // throttle may only resume once it has deferred.
  client_->WillNavigate(
      url, mojo::WrapCallbackWithDefaultInvokeIfNotRun(
               base::BindPostTaskToCurrentDefault(std::move(answered)), true));
}

void WebViewGuest::AskToOpenExternalApp(
    const GURL& url,
    const std::optional<url::Origin>& origin,
    bool may_remember,
    ExternalAppAnswered answered) {
  // Wrapped, as in AskPermission: unanswered opens nothing.
  ExternalAppAnswered once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      std::move(answered), false, false);
  link_asked_on_ =
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin();
  AskOnceShown(base::BindOnce(&WebViewGuest::AskUserToOpenLink,
                              base::Unretained(this), url,
                              origin.has_value() ? origin->GetURL() : GURL(),
                              may_remember, std::move(once)));
}

void WebViewGuest::AskUserToOpenLink(const GURL& url,
                                     const GURL& site,
                                     bool may_remember,
                                     ExternalAppAnswered answered) {
  // Takes back the last one, as the element does.
  own_screen_link_.RunAndReset();
  if (!may_.Run(wire::Permission::kAppRequests)) {
    LOG(INFO) << "domicile: a <webview>'s page asked to open a "
              << url.GetScheme() << ": link; asking on Domicile's own screen.";
    own_screen_link_ = AskOwnScreenToOpenLinkSlot().Run(url, site, may_remember,
                                                        std::move(answered));
    return;
  }
  // Logged before asking; the external app guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page asked to open a "
            << url.GetScheme() << ": link; asking the shell.";
  AskInTurn(
      WebViewQuestion::kExternalApp, asker_,
      base::BindOnce(
          [](const GURL& url, const GURL& site, bool may_remember,
             ExternalAppAnswered once, mojom::WebViewGuestClient& element,
             base::OnceClosure answered) {
            element.ExternalAppRequested(
                url, site, may_remember,
                std::move(once).Then(std::move(answered)));
          },
          url, site, may_remember, std::move(answered)));
}

void WebViewGuest::CloseIfNothingLoaded() {
  content::NavigationController& history = guest_contents_->GetController();
  // A page moved from another profile has a history before it loads.
  if (window_id_.empty() || is_app_page() || !history.IsInitialNavigation() ||
      !history.GetLastCommittedEntry()->IsInitialEntry()) {
    return;
  }
  // The new window guard greps for this.
  LOG(INFO) << "domicile: closing browser window " << window_id_
            << ", whose address loaded no page.";
  Close();
}

int WebViewGuest::AskToSignIn(const GURL& url,
                              const std::string& realm,
                              bool proxy,
                              bool secure,
                              SignInAnswered answered) {
  const int id = ++last_sign_in_;
  // Wrapped, as in AskPermission: unanswered cancels. Bound to a weak
  // pointer, so an answer after the guest is gone still runs `answered`.
  auto once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, int id, SignInAnswered answered,
             bool sign_in, const std::string& username,
             const std::string& password) {
            if (guest && guest->open_sign_in_ == id) {
              guest->open_sign_in_ = 0;
            }
            if (!sign_in) {
              std::move(answered).Run(std::nullopt);
              return;
            }
            std::move(answered).Run(std::make_pair(
                base::UTF8ToUTF16(username), base::UTF8ToUTF16(password)));
          },
          weak_factory_.GetWeakPtr(), id, std::move(answered)),
      false, std::string(), std::string());
  AskOnceShown(base::BindOnce(&WebViewGuest::AskUserToSignIn,
                              base::Unretained(this), id, url, realm, proxy,
                              secure, std::move(once)));
  return id;
}

void WebViewGuest::AskUserToSignIn(int id,
                                   const GURL& url,
                                   const std::string& realm,
                                   bool proxy,
                                   bool secure,
                                   SignedIn answered) {
  open_sign_in_ = id;
  if (!may_.Run(wire::Permission::kAppRequests)) {
    AskOwnScreenForSignIn(id, url, realm, proxy, secure, std::move(answered));
    return;
  }
  // The user let the shell answer meanwhile.
  std::ignore = std::exchange(own_sign_in_, std::nullopt);
  // Logged before asking; the sign-in guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s " << (proxy ? "proxy" : "site")
            << " asked to sign in; asking the shell.";
  AskInTurn(
      WebViewQuestion::kSignIn, asker_,
      base::BindOnce(
          [](const GURL& url, const std::string& realm, bool proxy, bool secure,
             SignedIn once, mojom::WebViewGuestClient& element,
             base::OnceClosure answered) {
            element.SignInRequested(url, realm, proxy, secure,
                                    std::move(once).Then(std::move(answered)));
          },
          url, realm, proxy, secure, std::move(answered)));
}

void WebViewGuest::AskOwnScreenForSignIn(int id,
                                         const GURL& url,
                                         const std::string& realm,
                                         bool proxy,
                                         bool secure,
                                         SignedIn answered) {
  if (own_sign_in_.has_value()) {
    if (own_sign_in_->url == url && own_sign_in_->realm == realm &&
        own_sign_in_->proxy == proxy) {
      own_sign_in_->waiting.emplace(id, std::move(answered));
      return;
    }
    LOG(INFO) << "domicile: a <webview>'s page asked for a second sign-in "
                 "while the user answers one; canceled.";
    return;
  }
  if (own_sign_in_refused_) {
    LOG(INFO) << "domicile: a <webview>'s page asked to sign in again after "
                 "the user canceled; canceled.";
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s " << (proxy ? "proxy" : "site")
            << " asked to sign in; asking on Domicile's own screen.";
  own_sign_in_.emplace(
      OwnSignIn{.first = id, .url = url, .realm = realm, .proxy = proxy});
  own_sign_in_->waiting.emplace(id, std::move(answered));
  base::ScopedClosureRunner asking = AskOwnScreenToSignInSlot().Run(
      url, proxy, secure,
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(
          base::BindOnce(&WebViewGuest::OwnScreenSignedIn,
                         weak_factory_.GetWeakPtr(), id),
          false, std::string(), std::string()));
  // Answered already if no shell is up to ask it above.
  if (own_sign_in_.has_value()) {
    own_sign_in_->asking = std::move(asking);
  }
}

// `id` is the request that put the question up. One taken back answers too,
// with no: nobody waits for it, and it is no refusal.
void WebViewGuest::OwnScreenSignedIn(int id,
                                     bool sign_in,
                                     const std::string& username,
                                     const std::string& password) {
  if (!own_sign_in_.has_value() || own_sign_in_->first != id) {
    return;
  }
  OwnSignIn answered = *std::exchange(own_sign_in_, std::nullopt);
  own_sign_in_refused_ = !sign_in;
  for (auto& [request, waiting] : answered.waiting) {
    std::move(waiting).Run(sign_in, username, password);
  }
}

void WebViewGuest::WithdrawSignIn(int id) {
  AskOnceShown(base::BindOnce(&WebViewGuest::TakeBackSignIn,
                              base::Unretained(this), id));
}

void WebViewGuest::TakeBackSignIn(int id) {
  if (own_sign_in_.has_value() && own_sign_in_->waiting.erase(id) != 0) {
    if (own_sign_in_->waiting.empty()) {
      std::ignore = std::exchange(own_sign_in_, std::nullopt);
    }
    return;
  }
  if (open_sign_in_ != id || id == 0) {
    return;
  }
  open_sign_in_ = 0;
  if (turns_.Withdraw(WebViewQuestion::kSignIn, asker_)) {
    client_->SignInWithdrawn();
  }
}

int WebViewGuest::AskPrompt(mojom::WebViewPromptPtr prompt,
                            PromptAnswered answered) {
  // Its own number, not this page's: a page's prompts wait for each other.
  const int id = turns_.Join();
  if (GoesWithItsPage(prompt->kind)) {
    page_prompts_.insert(id);
  }
  ++unanswered_prompts_;
  // Wrapped, as in AskToSignIn: unanswered is no.
  PromptAnswered once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, int id, PromptAnswered answered,
             bool accepted, int choice, std::string text) {
            if (guest) {
              --guest->unanswered_prompts_;
              guest->page_prompts_.erase(id);
              guest->own_screen_prompts_.erase(id);
            }
            // Logged for the prompt guard. Never the text, which may be a PIN.
            LOG(INFO) << "domicile: a <webview>'s prompt was answered: "
                      << (accepted ? "yes." : "no.");
            std::move(answered).Run(accepted, choice, std::move(text));
          },
          weak_factory_.GetWeakPtr(), id, std::move(answered)),
      false, 0, std::string());
  AskOnceShown(base::BindOnce(&WebViewGuest::AskUserPrompt,
                              base::Unretained(this), id, std::move(prompt),
                              std::move(once)));
  return id;
}

void WebViewGuest::AskUserPrompt(int id,
                                 mojom::WebViewPromptPtr prompt,
                                 PromptAnswered answered) {
  if (HandsSomethingOver(prompt->kind) &&
      !may_.Run(wire::Permission::kAppRequests)) {
    LOG(INFO) << "domicile: a <webview> needs an answer to a " << prompt->kind
              << " prompt; asking on Domicile's own screen.";
    own_screen_prompts_[id] =
        AskOwnScreenPromptSlot().Run(*prompt, std::move(answered));
    return;
  }
  // Logged before asking; the prompt guard greps for it.
  LOG(INFO) << "domicile: a <webview> needs an answer to a " << prompt->kind
            << " prompt; asking the shell.";
  AskInTurn(
      WebViewQuestion::kPrompt, id,
      base::BindOnce(
          [](mojom::WebViewPromptPtr prompt, PromptAnswered once,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.PromptRequested(
                std::move(prompt),
                base::BindOnce(
                    [](PromptAnswered once, bool accepted, int32_t choice,
                       const std::string& text) {
                      std::move(once).Run(accepted, choice, text);
                    },
                    std::move(once))
                    .Then(std::move(answered)));
          },
          std::move(prompt), std::move(answered)));
}

void WebViewGuest::WithdrawPrompt(int id) {
  AskOnceShown(base::BindOnce(&WebViewGuest::TakeBackPrompt,
                              base::Unretained(this), id));
}

void WebViewGuest::TakeBackPrompt(int id) {
  // Destroyed out of the map: taken back, a prompt erases its own entry.
  if (const auto asked = own_screen_prompts_.extract(id)) {
    return;
  }
  if (turns_.Withdraw(WebViewQuestion::kPrompt, id)) {
    client_->PromptWithdrawn();
  }
}

int WebViewGuest::AskIdentity(mojom::WebViewIdentityRequestPtr request,
                              IdentityAnswered answered) {
  const int id = ++last_identity_;
  // Wrapped, as in AskPrompt: unanswered is kNone.
  auto once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, int id,
             IdentityAnswered answered, mojom::WebViewIdentityAction action,
             int32_t index) {
            if (guest && guest->open_identity_ == id) {
              guest->open_identity_ = 0;
            }
            // Logged for the sign-in-with guard.
            LOG(INFO) << "domicile: a <webview>'s sign-in step was "
                         "answered: "
                      << action << ".";
            std::move(answered).Run(action, index);
          },
          weak_factory_.GetWeakPtr(), id, std::move(answered)),
      mojom::WebViewIdentityAction::kNone, 0);
  AskOnceShown(base::BindOnce(&WebViewGuest::AskUserForIdentity,
                              base::Unretained(this), id, std::move(request),
                              std::move(once)));
  return id;
}

void WebViewGuest::AskUserForIdentity(int id,
                                      mojom::WebViewIdentityRequestPtr request,
                                      IdentityAnswered answered) {
  open_identity_ = id;
  own_identity_.RunAndReset();
  if (!may_.Run(wire::Permission::kAppRequests)) {
    KeepIdentityFromShell(*request, std::move(answered));
    return;
  }
  // Logged before asking; the sign-in-with guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page signs in with an identity "
               "provider; asking the shell to show its "
            << request->step << " step.";
  AskInTurn(
      WebViewQuestion::kIdentity, asker_,
      base::BindOnce(
          [](mojom::WebViewIdentityRequestPtr request, IdentityAnswered once,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.IdentityRequested(
                std::move(request), std::move(once).Then(std::move(answered)));
          },
          std::move(request), std::move(answered)));
}

void WebViewGuest::KeepIdentityFromShell(
    const mojom::WebViewIdentityRequest& request,
    IdentityAnswered answered) {
  switch (request.step) {
    case mojom::WebViewIdentityStep::kLoading:
    case mojom::WebViewIdentityStep::kVerifying:
      // Nothing to ask. Held, because an answer would end the sign-in.
      own_identity_ = base::ScopedClosureRunner(
          base::BindOnce([](IdentityAnswered) {}, std::move(answered)));
      return;
    case mojom::WebViewIdentityStep::kAccounts:
    case mojom::WebViewIdentityStep::kSignedOut:
    case mojom::WebViewIdentityStep::kError:
      break;
  }
  if (!request.button) {
    // The screen would cover the desk for something nobody asked for.
    LOG(INFO) << "domicile: a <webview>'s page offers to sign in unasked, and "
                 "the shell may not answer; it is not offered.";
    std::move(answered).Run(mojom::WebViewIdentityAction::kNone, 0);
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s page signs in with an identity "
               "provider; asking on Domicile's own screen, step "
            << request.step << ".";
  own_identity_ = AskOwnScreenForIdentitySlot().Run(
      guest_contents_->GetPrimaryMainFrame()
          ->GetLastCommittedOrigin()
          .GetTupleOrPrecursorTupleIfOpaque()
          .GetURL(),
      request, std::move(answered));
}

void WebViewGuest::WithdrawIdentity(int id) {
  AskOnceShown(base::BindOnce(&WebViewGuest::TakeBackIdentity,
                              base::Unretained(this), id));
}

void WebViewGuest::TakeBackIdentity(int id) {
  if (open_identity_ != id || id == 0) {
    return;
  }
  open_identity_ = 0;
  // The sign-in-with guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s sign-in step was withdrawn.";
  if (own_identity_) {
    own_identity_.RunAndReset();
    return;
  }
  if (turns_.Withdraw(WebViewQuestion::kIdentity, asker_)) {
    client_->IdentityWithdrawn();
  }
}

WebViewGuest* WebViewGuest::OpenWindowAt(const GURL& url,
                                         const GuestLoadOptions& load,
                                         bool behind) {
  // A page in an app's <webview> is in the app's storage, which a browser
  // window does not share: its window has the profile's own. See
  // WebViewEmbedder::kApp.
  return Host().Open(*guest_contents_->GetBrowserContext(),
                     NewWindowFrom::kPage, url, load,
                     embedder_ == WebViewEmbedder::kApp
                         ? std::optional<WebViewPartition>()
                         : partition(),
                     behind);
}

void WebViewGuest::BindPagePicker(
    content::RenderFrameHost& frame,
    mojo::PendingReceiver<mojom::PagePicker> receiver) {
  page_pickers_.Add(this, std::move(receiver), frame.GetGlobalId());
  page_pickers_.set_disconnect_handler(base::BindRepeating(
      &WebViewGuest::PagePickerClosed, base::Unretained(this)));
}

void WebViewGuest::Pick(mojom::WebViewPickerPtr picker,
                        PickCallback callback) {
  // The frame can go, or its page be left, before its message is read. Such a
  // page has nothing to pick for, and the page in its place may have no view.
  content::RenderFrameHost* frame =
      content::RenderFrameHost::FromID(page_pickers_.current_context());
  if (!frame || !frame->IsActive() || !frame->GetView()) {
    std::move(callback).Run(/*picked=*/false, std::string());
    return;
  }
  // The anchor arrives in the frame's local root's DIPs.
  picker->anchor.set_origin(
      InPage(*frame->GetView(), picker->anchor.origin()));
  open_picker_ = page_pickers_.current_receiver();
  // Logged before asking; the picker guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page needs a " << picker->kind
            << " picker; asking the shell.";
  // Wrapped, as in AskPrompt: unanswered is no.
  auto once = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, mojo::ReceiverId id,
             PickCallback callback, bool picked, const std::string& value) {
            if (guest && guest->open_picker_ == id) {
              guest->open_picker_.reset();
            }
            // Logged for the picker guard. Never the value.
            LOG(INFO) << "domicile: a <webview>'s picker was answered: "
                      << (picked ? "picked." : "kept.");
            std::move(callback).Run(picked, value);
          },
          weak_factory_.GetWeakPtr(), *open_picker_, std::move(callback)),
      false, std::string());
  AskInTurn(
      WebViewQuestion::kPicker, asker_,
      base::BindOnce(
          [](mojom::WebViewPickerPtr picker,
             base::OnceCallback<void(bool, const std::string&)> once,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.PickerRequested(std::move(picker),
                                    std::move(once).Then(std::move(answered)));
          },
          std::move(picker), std::move(once)));
}

void WebViewGuest::PagePickerClosed() {
  if (open_picker_ == page_pickers_.current_receiver()) {
    open_picker_.reset();
    if (turns_.Withdraw(WebViewQuestion::kPicker, asker_)) {
      client_->PickerWithdrawn();
    }
  }
}

void WebViewGuest::Navigate(const GURL& url) {
  NavigateWith(url, GuestLoadOptions());
}

void WebViewGuest::NavigateWith(const GURL& url,
                                const GuestLoadOptions& options) {
  // This object is destroyed with the guest's WebContents, so guest_contents_
  // is never null here.
  // Navigating before the attach finishes is safe: content brings the guest
  // up during the attach.
  CHECK(guest_contents_);
  // The user's, who may go anywhere, as may its redirects.
  agent_site_.reset();
  Load(url, options);
}

bool WebViewGuest::NavigateForExtension(const GURL& url) {
  CHECK(guest_contents_);
  if (agent_site_.has_value() && !IsOnAgentSite(*agent_site_, url)) {
    LOG(INFO) << "domicile: an agent is kept on " << agent_site_->Serialize()
              << "; an extension did not take its page to "
              << url.possibly_invalid_spec() << ".";
    return false;
  }
  Load(url, GuestLoadOptions());
  return true;
}

void WebViewGuest::Load(const GURL& url, const GuestLoadOptions& options) {
  // The page that asked to close goes, so the window stays for this one.
  closes_once_answered_ = false;

  // The URL often comes from a page (`target="_blank"`) or an extension
  // (`tabs.update`), and a guest on domicile:// would give it shell access,
  // as would a data: page with that origin.
  // Show about:blank#blocked, as content does, so the address bar explains.
  const bool may_show = MayShowInWebView(url, app_host_) &&
                        MayShowInWebView(options.base_url_for_data_url,
                                         app_host_);
  if (!may_show) {
    LOG(WARNING) << "domicile: a <webview> may not show "
                 << url.possibly_invalid_spec() << "; it is blocked.";
  }
  content::NavigationController::LoadURLParams params(
      may_show ? url : GURL(content::kBlockedURL));
  params.transition_type = ui::PAGE_TRANSITION_AUTO_TOPLEVEL;
  // A window given a user agent (an Electron session's) loads as it.
  if (!guest_contents_->GetUserAgentOverride().ua_string_override.empty()) {
    params.override_user_agent =
        content::NavigationController::UA_OVERRIDE_TRUE;
  }
  if (may_show) {
    params.referrer = options.referrer;
    // about:blank and data: take the initiator's origin or process, which a
    // window with no opener shares nothing of.
    if (!url.SchemeIs(url::kAboutScheme) && !url.SchemeIs(url::kDataScheme)) {
      params.initiator_origin = options.initiator_origin;
    }
    params.extra_headers = options.extra_headers;
    if (!options.base_url_for_data_url.is_empty()) {
      params.load_type = content::NavigationController::LOAD_TYPE_DATA;
      params.base_url_for_data_url = options.base_url_for_data_url;
    } else if (options.post_data) {
      params.load_type = content::NavigationController::LOAD_TYPE_HTTP_POST;
      params.post_data = options.post_data;
    }
  }
  guest_contents_->GetController().LoadURLWithParams(params);
}

WebViewGuest::HistoryEntry::HistoryEntry(GURL url,
                                         std::u16string title,
                                         std::optional<blink::PageState> state)
    : url(std::move(url)), title(std::move(title)), state(std::move(state)) {}
WebViewGuest::HistoryEntry::HistoryEntry(const HistoryEntry&) = default;
WebViewGuest::HistoryEntry::HistoryEntry(HistoryEntry&&) = default;
WebViewGuest::HistoryEntry& WebViewGuest::HistoryEntry::operator=(
    const HistoryEntry&) = default;
WebViewGuest::HistoryEntry& WebViewGuest::HistoryEntry::operator=(
    HistoryEntry&&) = default;
WebViewGuest::HistoryEntry::~HistoryEntry() = default;

void WebViewGuest::RestoreHistory(const std::vector<HistoryEntry>& entries,
                                  int index) {
  CHECK(guest_contents_);
  CHECK_GE(index, 0);
  CHECK_LT(index, static_cast<int>(entries.size()));
  // As Navigate: a user agent the window was given is the entries' too.
  const bool overriding =
      !guest_contents_->GetUserAgentOverride().ua_string_override.empty();
  // One for all of them: entries that shared a frame's document share it again.
  const std::unique_ptr<content::NavigationEntryRestoreContext> context =
      content::NavigationEntryRestoreContext::Create();
  std::vector<std::unique_ptr<content::NavigationEntry>> restored;
  for (const HistoryEntry& entry : entries) {
    const bool may_show = MayShowInWebView(entry.url, app_host_);
    if (!may_show) {
      LOG(WARNING) << "domicile: a <webview> may not show "
                   << entry.url.possibly_invalid_spec()
                   << "; its restored entry is blocked.";
    }
    std::unique_ptr<content::NavigationEntry> made =
        RestoredEntry(may_show ? entry.url : GURL(content::kBlockedURL),
                      entry.title, *guest_contents_);
    // It holds the address too, so a blocked one goes without.
    if (may_show && entry.state.has_value()) {
      made->SetPageState(*entry.state, context.get());
    }
    made->SetIsOverridingUserAgent(overriding);
    restored.push_back(std::move(made));
  }
  content::NavigationController& history = guest_contents_->GetController();
  history.Restore(index, content::RestoreType::kRestored, &restored);
  history.LoadIfNecessary();
}

std::optional<WebViewPartition> WebViewGuest::partition() const {
  const content::StoragePartitionConfig& config =
      guest_contents_->GetPrimaryMainFrame()->GetStoragePartition()->GetConfig();
  if (config.is_default()) {
    return std::nullopt;
  }
  // ParamsFor makes every other partition a guest has.
  CHECK_EQ(config.partition_domain(), kWebViewPartitionDomain);
  return WebViewPartition{.name = config.partition_name(),
                          .persist = !config.in_memory()};
}

void WebViewGuest::PinToApp(const std::string& app_host) {
  CHECK(app_host_.empty());
  app_host_ = app_host;
}

void WebViewGuest::ShowAsWebApp() {
  web_app_ = true;
}

void WebViewGuest::GoBack() {
  CHECK(guest_contents_);

  agent_site_.reset();
  // GoBack does nothing with no history, which is a normal case, not a bad
  // message.
  guest_contents_->GetController().GoBack();
}

void WebViewGuest::GoBackInNewWindow() {
  CHECK(guest_contents_);

  // Nowhere to go is a normal case, as for GoBack, not a bad message.
  if (guest_contents_->GetController().CanGoBack()) {
    OpenHistoryStep({.kind = HistoryStep::Kind::kBack});
  }
}

void WebViewGuest::GoForwardInNewWindow() {
  CHECK(guest_contents_);

  if (guest_contents_->GetController().CanGoForward()) {
    OpenHistoryStep({.kind = HistoryStep::Kind::kForward});
  }
}

namespace {

// `entry` as a history menu lists it.
mojom::WebViewHistoryEntryPtr MenuEntry(content::NavigationEntry& entry) {
  const content::FaviconStatus& favicon = entry.GetFavicon();
  std::string icon;
  if (favicon.valid && !favicon.image.IsEmpty()) {
    scoped_refptr<base::RefCountedMemory> png = favicon.image.As1xPNGBytes();
    icon = PngAsDataUrl(base::span<const uint8_t>(*png));
  }
  return mojom::WebViewHistoryEntry::New(
      entry.GetUniqueID(), entry.GetVirtualURL(),
      base::UTF16ToUTF8(entry.GetTitleForDisplay()), std::move(icon));
}

// The index of the entry with unique id `id` in `history`, or nothing when no
// entry has it or it is the page shown, where going to it would reload.
// NavigationController has no public lookup by id.
std::optional<int> IndexOfEntry(content::NavigationController& history,
                                int32_t id) {
  for (int i = 0; i < history.GetEntryCount(); ++i) {
    if (history.GetEntryAtIndex(i)->GetUniqueID() == id) {
      return i == history.GetLastCommittedEntryIndex() ? std::nullopt
                                                       : std::optional(i);
    }
  }
  return std::nullopt;
}

}  // namespace

void WebViewGuest::ListHistory(ListHistoryCallback callback) {
  CHECK(guest_contents_);

  content::NavigationController& history = guest_contents_->GetController();
  std::vector<mojom::WebViewHistoryEntryPtr> entries;
  for (int i = 0; i < history.GetEntryCount(); ++i) {
    entries.push_back(MenuEntry(*history.GetEntryAtIndex(i)));
  }
  // The last committed entry, not a pending one: the menus list the pages
  // either side of the one the page shows.
  std::move(callback).Run(
      HistoryMenu(std::move(entries), history.GetLastCommittedEntryIndex()));
}

void WebViewGuest::GoToHistoryEntry(int32_t id) {
  CHECK(guest_contents_);

  content::NavigationController& history = guest_contents_->GetController();
  // A missing id, or the current page's, is a normal case: the history changed
  // after the shell listed it, as when the page navigated with the menu open.
  const std::optional<int> index = IndexOfEntry(history, id);
  if (index.has_value()) {
    agent_site_.reset();
    history.GoToIndex(*index);
  }
}

void WebViewGuest::GoToHistoryEntryInNewWindow(int32_t id) {
  CHECK(guest_contents_);

  // As GoToHistoryEntry, a missing id is a normal case.
  const std::optional<int> index =
      IndexOfEntry(guest_contents_->GetController(), id);
  if (index.has_value()) {
    OpenHistoryStep({.kind = HistoryStep::Kind::kEntry, .index = *index});
  }
}

void WebViewGuest::OpenHistoryStep(HistoryStep step) {
  CHECK(guest_contents_);
  // An app module's history holds its own domicile:// pages, which only a
  // window pinned to it may show, and a copy would not be.
  if (!app_host_.empty()) {
    LOG(WARNING) << "domicile: app window " << window_id_
                 << " may not open its history in a new window; refused.";
    return;
  }
  // A page in an app's <webview>: a copy of its history would carry the app's
  // storage into a browser window. See WebViewEmbedder::kApp.
  if (embedder_ == WebViewEmbedder::kApp) {
    LOG(WARNING) << "domicile: a page in an app's <webview> may not open its "
                    "history in a new window; refused.";
    return;
  }
  Host().OpenHistoryStep(*this, step);
}

void WebViewGuest::TakeHistoryStep(WebViewGuest& source, HistoryStep step) {
  CHECK(guest_contents_);
  CHECK(source.guest_contents_);

  content::NavigationController& history = guest_contents_->GetController();
  // Reloads on the step, as WebContents::Clone's copy does.
  history.CopyStateFrom(&source.guest_contents_->GetController(),
                        /*needs_reload=*/true);
  switch (step.kind) {
    case HistoryStep::Kind::kBack:
      history.GoBack();
      break;
    case HistoryStep::Kind::kForward:
      history.GoForward();
      break;
    case HistoryStep::Kind::kEntry:
      history.GoToIndex(step.index);
      break;
  }
  // The history-in-a-new-window guard greps for this.
  LOG(INFO) << "domicile: browser window " << window_id_
            << " took a step through a copy of another page's history.";
}

void WebViewGuest::MoveHistoryFrom(WebViewGuest& source,
                                   const PageMove& move) {
  CHECK(guest_contents_);
  CHECK(source.guest_contents_);

  content::NavigationController& from =
      source.guest_contents_->GetController();
  content::NavigationController& history = guest_contents_->GetController();
  // A page that never committed has only its initial entry, and no history.
  if (!from.GetLastCommittedEntry()->IsInitialEntry()) {
    const int current = from.GetLastCommittedEntryIndex();
    const int count = move.kind == PageMove::Kind::kNavigate
                          ? current + 1
                          : from.GetEntryCount();
    // Fresh entries, not copies: a copy carries its SiteInstance and page
    // state, which belong to the other profile.
    std::vector<std::unique_ptr<content::NavigationEntry>> entries;
    for (int i = 0; i < count; ++i) {
      content::NavigationEntry& entry = *from.GetEntryAtIndex(i);
      std::unique_ptr<content::NavigationEntry> moved =
          RestoredEntry(entry.GetURL(), entry.GetTitle(), *guest_contents_);
      entries.push_back(std::move(moved));
    }
    const int selected =
        move.kind == PageMove::Kind::kHistory
            ? std::clamp(current + move.offset, 0, count - 1)
            : current;
    history.Restore(selected, content::RestoreType::kRestored, &entries);
    moved_page_unloaded_ = move.kind == PageMove::Kind::kNavigate;
    if (moved_page_unloaded_) {
      // `source` may have been on its way too, its old page another profile's.
      moved_page_profile_ =
          source.moved_page_profile_.empty()
              ? Host().ProfileOf(*source.guest_contents_->GetBrowserContext())
              : source.moved_page_profile_;
    }
  }

  if (move.kind == PageMove::Kind::kNavigate) {
    // As Navigate: a page's link may name an address no <webview> shows.
    const bool may_show = MayShowInWebView(move.url, app_host_);
    content::NavigationController::LoadURLParams params(
        may_show ? move.url : GURL(content::kBlockedURL));
    params.referrer = move.referrer;
    params.initiator_origin = move.initiator_origin;
    params.transition_type = move.transition;
    history.LoadURLWithParams(params);
  } else {
    history.LoadIfNecessary();
  }
  LOG(INFO) << "domicile: browser window " << window_id_
            << " took its old page's history.";
}

void WebViewGuest::LoadMovedPage() {
  content::NavigationController& history = guest_contents_->GetController();
  // Another navigation is on its way, and comes here too if it shows no page.
  if (!moved_page_unloaded_ || history.GetPendingEntry() != nullptr) {
    return;
  }
  moved_page_unloaded_ = false;
  LOG(INFO) << "domicile: browser window " << window_id_
            << " loads its old page again, as what it moved for is no page.";
  const std::string profile = std::exchange(moved_page_profile_, {});
  moved_page_returning_ = true;
  // Here all the same when that profile was removed since.
  if (profile == Host().ProfileOf(*guest_contents_->GetBrowserContext()) ||
      !Host().Reopen(*this, profile, PageMove())) {
    LoadMovedPageHere();
  }
}

void WebViewGuest::LoadMovedPageHere() {
  content::NavigationController& history = guest_contents_->GetController();
  if (!std::exchange(moved_page_returning_, false) ||
      history.GetPendingEntry() != nullptr) {
    return;
  }
  // The move's own load cleared what Restore set.
  history.SetNeedsReload();
  history.LoadIfNecessary();
}

void WebViewGuest::Replaced(bool unloaded) {
  // The window's page is the next guest's to load, or to send back.
  moved_page_unloaded_ = false;
  // Before the pipe closes, so the element hears it.
  client_->Replaced(unloaded);
  // The element picks and outlines in the new page.
  element_picker_.reset();
  page_places_.reset();
  receiver_.reset();
  Unclient();
  find_text_.clear();
  LOG(INFO) << "domicile: browser window " << window_id_
            << "'s page was replaced by one "
            << (unloaded ? "that is unloaded." : "in another browser profile.");
}

std::optional<std::string> WebViewGuest::ProfileToMoveTo(const GURL& from,
                                                         const GURL& to) {
  return Host().ProfileToMoveTo(*this, from, to);
}

void WebViewGuest::MoveToProfile(const std::string& profile,
                                 const PageMove& move) {
  // The next guest loads the old page if it is wanted. This one lives on a
  // while, and its canceled navigation would load it here.
  moved_page_unloaded_ = false;
  Host().Reopen(*this, profile, move);
}

void WebViewGuest::GoForward() {
  CHECK(guest_contents_);
  agent_site_.reset();
  guest_contents_->GetController().GoForward();
}

void WebViewGuest::Stop() {
  CHECK(guest_contents_);
  // NavigationController has no Stop; the WebContents cancels the load.
  guest_contents_->Stop();
}

void WebViewGuest::Reload() {
  CHECK(guest_contents_);
  agent_site_.reset();
  // With `check_for_repost`, reloading a POST result asks first, through
  // ShowRepostFormWarningDialog, instead of reposting without asking.
  guest_contents_->GetController().Reload(content::ReloadType::NORMAL,
                                          /*check_for_repost=*/true);
}

void WebViewGuest::ReloadIgnoringCache() {
  CHECK(guest_contents_);
  // Asks before reposting a form, as Reload does.
  guest_contents_->GetController().Reload(content::ReloadType::BYPASSING_CACHE,
                                          /*check_for_repost=*/true);
}

void WebViewGuest::SetZoom(double factor) {
  CHECK(guest_contents_);

  // The element throws a RangeError first, so this is a bad message.
  if (!(factor >= blink::kMinimumBrowserZoomFactor &&
        factor <= blink::kMaximumBrowserZoomFactor)) {
    receiver_.ReportBadMessage(
        "domicile: a <webview> asked for a zoom outside the browser's range.");
    return;
  }
  // A page in disabled mode keeps its zoom, as Chrome's zoom keys leave it.
  // The element's `zoom` is unchanged, which tells the shell.
  ZoomTo(factor);
}

void WebViewGuest::Find(const std::string& text, bool forward) {
  CHECK(guest_contents_);

  const std::u16string search = base::UTF8ToUTF16(text);
  // The element sends StopFinding instead, and content NOTREACHEDs on empty
  // text.
  if (search.empty()) {
    receiver_.ReportBadMessage(
        "domicile: a <webview> asked to find nothing in its page.");
    return;
  }

  // As in Chrome's find bar: the same text moves to the next match, new text
  // starts over.
  const bool new_session = search != find_text_;
  if (new_session) {
    find_text_ = search;
  }

  auto options = blink::mojom::FindOptions::New();
  options->forward = forward;
  options->new_session = new_session;
  // Keep content's delay, which debounces typing in a find bar.
  guest_contents_->Find(find_text_, std::move(options), /*skip_delay=*/false,
                        [this, new_session](int request_id) {
                          if (new_session) {
                            find_session_id_ = request_id;
                          }
                        });
}

void WebViewGuest::StopFinding(bool keep_selection) {
  CHECK(guest_contents_);
  guest_contents_->StopFinding(keep_selection
                                   ? content::STOP_FIND_ACTION_KEEP_SELECTION
                                   : content::STOP_FIND_ACTION_CLEAR_SELECTION);
  EndFind();
}

double WebViewGuest::GetZoomFactor() const {
  return blink::ZoomLevelToZoomFactor(Zoom().GetZoomLevel());
}

bool WebViewGuest::ZoomTo(double factor) {
  CHECK(factor >= blink::kMinimumBrowserZoomFactor &&
        factor <= blink::kMaximumBrowserZoomFactor);
  const double level = blink::ZoomFactorToZoomLevel(factor);

  switch (Zoom().zoom_mode()) {
    case zoom::ZoomController::ZOOM_MODE_DISABLED:
      return false;
    case zoom::ZoomController::ZOOM_MODE_MANUAL:
      // Keeps the factor and reports it; the page zooms itself.
      return Zoom().SetZoomLevel(level);
    case zoom::ZoomController::ZOOM_MODE_DEFAULT:
    case zoom::ZoomController::ZOOM_MODE_ISOLATED:
      // The site's zoom, or this tab's when isolated, as Chrome does.
      content::HostZoomMap::SetZoomLevel(guest_contents_, level);
      // The controller already reported this for pages with a host. This
      // covers error pages and uncommitted guests; ReportZoom skips
      // duplicates.
      ReportZoom();
      return true;
  }
}

zoom::ZoomController::ZoomMode WebViewGuest::GetZoomMode() const {
  return Zoom().zoom_mode();
}

void WebViewGuest::SetZoomMode(zoom::ZoomController::ZoomMode mode) {
  Zoom().SetZoomMode(mode);
  // Entering manual mode notifies before the controller keeps the factor, so
  // the report it caused can be stale.
  ReportZoom();
}

content::WebContents* WebViewGuest::GetOwnerWebContents() {
  // A browser window's owner is the shell's WebContents. See MakeWindow.
  if (!window_id_.empty()) {
    return owner_contents_.get();
  }
  content::RenderFrameHost* owner =
      content::RenderFrameHost::FromID(owner_rfh_id_);
  return owner ? content::WebContents::FromRenderFrameHost(owner) : nullptr;
}

const WebViewGuest* WebViewGuest::OwnerGuest() const {
  content::RenderFrameHost* owner =
      content::RenderFrameHost::FromID(owner_rfh_id_);
  return owner == nullptr
             ? nullptr
             : FromWebContents(content::WebContents::FromRenderFrameHost(owner));
}

content::GlobalRenderFrameHostId WebViewGuest::ShellPageFrame() const {
  // Ends at the guest whose owner is no guest: the shell's page. Only an app's
  // window and its page's <webview> have one that is.
  const WebViewGuest* guest = this;
  for (const WebViewGuest* outer = OwnerGuest(); outer != nullptr;
       outer = outer->OwnerGuest()) {
    guest = outer;
  }
  return guest->owner_rfh_id_;
}

content::RenderFrameHost* WebViewGuest::GetProspectiveOuterDocument() {
  // The shell's current document, which a reload replaces.
  if (!window_id_.empty()) {
    return owner_contents_ ? owner_contents_->GetPrimaryMainFrame() : nullptr;
  }
  return content::RenderFrameHost::FromID(owner_rfh_id_);
}

base::WeakPtr<content::BrowserPluginGuestDelegate>
WebViewGuest::GetGuestDelegateWeakPtr() {
  return weak_factory_.GetWeakPtr();
}

content::KeyboardEventProcessingResult WebViewGuest::PreHandleKeyboardEvent(
    content::WebContents* source,
    const input::NativeWebKeyboardEvent& event) {
  // A locked desk's keys are the lock screen's: a page gets none, as in
  // DomicileHost::ForwardKeyDown. The desk's own chords and the modifiers still
  // reach the shell, which may lock on a chord and must hear it let go.
  const bool locked = DeskLock::IsLocked();
  const auto rest = locked ? content::KeyboardEventProcessingResult::HANDLED
                           : content::KeyboardEventProcessingResult::NOT_HANDLED;

  const Modifiers held = HeldModifiers(event);

  // Every event, including releases: the shell tracks modifier state (Alt to
  // drag, Shift to resize). The registry drops unchanged states. Done before
  // matching so a chord's own modifiers are still reported.
  ShortcutRegistry::Get().SetModifiers(held);

  // Chords are claimed in evdev codes. Zero means no evdev code, which no
  // chord can name.
  const int evdev = ui::KeycodeConverter::DomCodeToEvdevCode(
      static_cast<ui::DomCode>(event.dom_code));
  if (evdev == 0) {
    return rest;
  }
  const Chord chord{static_cast<uint32_t>(evdev), held.alt, held.ctrl,
                    held.shift, held.meta};
  // Delivered only to the shell's page that draws this `<webview>`. Each
  // monitor has its own page, so broadcasting would run the chord once per
  // monitor. ShellPageFrame and not the owner: an app's <webview> is in a page
  // with no control channel.
  const content::GlobalRenderFrameHostId shell_page = ShellPageFrame();
  const Page page{shell_page.child_id.value(), shell_page.frame_routing_id};

  // A release lets go of a chord the page holds, wherever it was pressed. One
  // after a chord this took arrives only through patch 0100: Chromium drops
  // the key-ups of a handled key-down before they reach a delegate.
  //
  // Keys are matched by what the layout makes them, not by the physical key,
  // so a remapped key (`ctrl:nocaps`, `caps:swapescape`) acts as what it types.
  const ui::DomKey key(event.dom_key);
  if (event.GetType() == blink::WebInputEvent::Type::kKeyUp) {
    ShortcutRegistry::Get().Release(
        chord, ui::KeycodeConverter::IsDomKeyForModifier(key), page);
    return rest;
  }

  // Chords match on the first press only. The page hears no repeat of one, or
  // holding Meta+M would type "mmm" into it.
  const bool pressed =
      event.GetType() == blink::WebInputEvent::Type::kRawKeyDown ||
      event.GetType() == blink::WebInputEvent::Type::kKeyDown;
  // An Electron app has no extensions.
  base::OnceClosure run_extension_command;
  if (pressed && !locked && !app_page_ &&
      (held.alt || held.ctrl || held.meta)) {
    run_extension_command = ExtensionKeys().Run(*guest_contents_, event);
  }
  if (!pressed) {
    return rest;
  }
  if ((event.GetModifiers() & blink::WebInputEvent::kIsAutoRepeat) != 0) {
    return run_extension_command || ShortcutRegistry::Get().TakesRepeat(chord)
               ? content::KeyboardEventProcessingResult::HANDLED
               : rest;
  }

  // Escape leaves page fullscreen before the page sees it, as in Chrome, so a
  // page cannot keep the user in.
  if (!locked && page_fullscreen_ && key == ui::DomKey::ESCAPE) {
    guest_contents_->ExitFullscreen(/*will_cause_resize=*/true);
    return content::KeyboardEventProcessingResult::HANDLED;
  }

  // A matched chord is HANDLED so the page never sees it and cannot override a
  // desktop shortcut.
  if (ShortcutRegistry::Get().Press(chord, page)) {
    return content::KeyboardEventProcessingResult::HANDLED;
  }
  if (locked) {
    LOG(ERROR) << "domicile: the desk is locked; the key is refused to the "
                  "focused guest";
    return rest;
  }
  // Before the page, as in Chrome, so a page's own use of the keys does not
  // keep them from the extension.
  if (run_extension_command) {
    std::move(run_extension_command).Run();
    return content::KeyboardEventProcessingResult::HANDLED;
  }
  if (!ui::KeycodeConverter::IsDomKeyForModifier(key)) {
    client_->KeyDelivered();
    // An Electron app's page is no browser window, which agent seats hold.
    if (!app_page_) {
      PersonKeyed().Run(*guest_contents_);
    }
  }
  return content::KeyboardEventProcessingResult::NOT_HANDLED;
}

void WebViewGuest::WatchEscape(content::RenderWidgetHost& widget) {
  content::RenderFrameHost* frame = guest_contents_->GetFocusedFrame();
  // Unretained: this owns the watch.
  escape_ = std::make_unique<EscapeWatch>(
      widget,
      /*list=*/frame != nullptr && frame->GetRenderWidgetHost() != &widget,
      base::BindOnce(
          [](WebViewGuest* guest) {
            // A dialog the key opened holds the page until it is answered.
            if (!guest->dialogs_.shown()) {
              guest->EscapeUnhandled();
            }
          },
          base::Unretained(this)));
}

void WebViewGuest::EscapeUnhandled() {
  client_->UnhandledKeyDown("Escape", "Escape", /*alt_key=*/false,
                            /*ctrl_key=*/false, /*shift_key=*/false,
                            /*meta_key=*/false, /*repeat=*/false);
}

bool WebViewGuest::HandleKeyboardEvent(
    content::WebContents* source,
    const input::NativeWebKeyboardEvent& event) {
  if (app_page_ && app_page_->IgnoresMenuShortcuts()) {
    return false;
  }
  const int modifiers = event.GetModifiers();

  // Includes auto-repeats (e.g. holding Ctrl+Plus zooms repeatedly); the event
  // carries `repeat` so the shell can tell them apart.
  const bool pressed =
      event.GetType() == blink::WebInputEvent::Type::kRawKeyDown ||
      event.GetType() == blink::WebInputEvent::Type::kKeyDown;
  const bool chord =
      (modifiers & (blink::WebInputEvent::kAltKey |
                    blink::WebInputEvent::kControlKey |
                    blink::WebInputEvent::kMetaKey)) != 0;
  const ui::DomKey key(event.dom_key);
  const bool function = key >= ui::DomKey::F1 && key <= ui::DomKey::F24;

  if (pressed && !chord && extension_popup_ && key == ui::DomKey::ESCAPE) {
    EscapeUnhandled();
  } else if (pressed && (chord || function)) {
    client_->UnhandledKeyDown(
        ui::KeycodeConverter::DomKeyToKeyString(key),
        ui::KeycodeConverter::DomCodeToCodeString(
            static_cast<ui::DomCode>(event.dom_code)),
        (modifiers & blink::WebInputEvent::kAltKey) != 0,
        (modifiers & blink::WebInputEvent::kControlKey) != 0,
        (modifiers & blink::WebInputEvent::kShiftKey) != 0,
        (modifiers & blink::WebInputEvent::kMetaKey) != 0,
        (modifiers & blink::WebInputEvent::kIsAutoRepeat) != 0);
  } else if (event.GetType() == blink::WebInputEvent::Type::kKeyUp &&
             ui::KeycodeConverter::IsDomKeyForModifier(key)) {
    client_->UnhandledModifierUp(ui::KeycodeConverter::DomKeyToKeyString(key),
                                 ui::KeycodeConverter::DomCodeToCodeString(
                                     static_cast<ui::DomCode>(event.dom_code)));
  }
  return false;
}

void WebViewGuest::ContentsZoomChange(bool zoom_in) {
  if (app_page_) {
    app_page_->ZoomAsked(zoom_in);
  } else {
    client_->ZoomRequested(zoom_in);
  }
}

bool WebViewGuest::DomicileHoldKeyboardEvent(
    content::WebContents* source,
    content::RenderWidgetHost* widget,
    const input::NativeWebKeyboardEvent& event) {
  // Here and not in PreHandleKeyboardEvent, which does not say who gets the
  // key: an open list is a widget of its own.
  if (extension_popup_ && ui::DomKey(event.dom_key) == ui::DomKey::ESCAPE &&
      event.GetType() == blink::WebInputEvent::Type::kRawKeyDown &&
      (event.GetModifiers() & blink::WebInputEvent::kIsAutoRepeat) == 0) {
    WatchEscape(*widget);
  }
  return app_page_ && app_page_->HoldsKeyboardEvent(widget, event);
}

void WebViewGuest::DomicileCursorChanged(content::WebContents* source,
                                         content::RenderWidgetHost* widget,
                                         const ui::Cursor& cursor) {
  if (app_page_) {
    app_page_->CursorChanged(widget, cursor);
  }
}

void WebViewGuest::UpdatePreferredSize(content::WebContents* source,
                                       const gfx::Size& pref_size) {
  if (app_page_) {
    app_page_->PreferredSizeChanged(pref_size);
  }
}

void WebViewGuest::SetContentsBounds(content::WebContents* source,
                                     const gfx::Rect& bounds) {
  if (app_page_) {
    app_page_->ContentsBoundsAsked(bounds);
    return;
  }
  content::WebContents* shell = guest_contents_->GetOuterWebContents();
  if ((!opened_as_popup_ && !popup_window_.has_value()) || shell == nullptr) {
    return;
  }
  // From the screen's coordinates to the shell's document's.
  const gfx::Point corner = shell->GetContainerBounds().origin();
  const gfx::Rect in_shell = bounds - corner.OffsetFromOrigin();
  LOG(INFO) << "domicile: a popup's page asked for its window at "
            << in_shell.ToString() << ".";
  client_->BoundsRequested(in_shell);
}

bool WebViewGuest::HandleContextMenu(
    content::RenderFrameHost& render_frame_host,
    const content::ContextMenuParams& params) {
  CHECK(guest_contents_);
  // The guest's main frame view is the element's box. It exists because a
  // frame in this page just asked for a menu.
  content::RenderWidgetHostView* page =
      guest_contents_->GetPrimaryMainFrame()->GetView();
  CHECK(page);
  const gfx::Point in_page =
      gfx::ToRoundedPoint(page->TransformRootPointToViewCoordSpace(
          gfx::PointF(params.x, params.y)));

  if (!context_menu_taking_.is_null()) {
    LOG(INFO) << "domicile: a <webview>'s page asked for a context menu; "
                 "its embedder takes it.";
    context_menu_taking_.Run(params, in_page);
    return true;
  }

  context_menu_id_ += 1;
  context_menu_frame_ = render_frame_host.GetGlobalId();
  context_menu_document_ = render_frame_host.GetWeakDocumentPtr();
  context_menu_params_ = params;
  context_menu_extensions_ = ExtensionMenus().Run(*guest_contents_, params);

  // The context menu guard greps for this line.
  LOG(INFO) << "domicile: a <webview>'s page asked for a context menu; "
               "asking the shell to draw it.";
  mojom::WebViewContextMenuPtr menu =
      AsWebViewContextMenu(context_menu_id_, params, in_page);
  menu->extension_items = context_menu_extensions_->json();
  client_->ContextMenuRequested(std::move(menu));
  return true;
}

void WebViewGuest::RunContextMenuAction(
    int32_t menu,
    mojom::WebViewContextMenuAction action) {
  CHECK(guest_contents_);
  if (!IsNewestContextMenu(menu)) {
    return;
  }
  const content::ContextMenuParams& params = *context_menu_params_;
  if (!Offers(params, action)) {
    receiver_.ReportBadMessage(
        "domicile: a <webview> asked a context menu for an action it does not "
        "offer.");
    return;
  }
  // The frame navigated away after the menu was drawn.
  content::RenderFrameHost* frame =
      content::RenderFrameHost::FromID(context_menu_frame_);
  if (frame == nullptr) {
    LOG(INFO) << "domicile: the page a <webview>'s context menu was for is "
                 "gone; dropping the action.";
    return;
  }

  LOG(INFO) << "domicile: a <webview>'s context menu ran action "
            << static_cast<int>(action) << ".";
  switch (action) {
    case mojom::WebViewContextMenuAction::kUndo:
      EditFrame(*frame, mojom::FrameEdit::kUndo);
      return;
    case mojom::WebViewContextMenuAction::kRedo:
      EditFrame(*frame, mojom::FrameEdit::kRedo);
      return;
    case mojom::WebViewContextMenuAction::kCut:
      EditFrame(*frame, mojom::FrameEdit::kCut);
      return;
    case mojom::WebViewContextMenuAction::kCopy:
      EditFrame(*frame, mojom::FrameEdit::kCopy);
      return;
    case mojom::WebViewContextMenuAction::kPaste:
      EditFrame(*frame, mojom::FrameEdit::kPaste);
      return;
    case mojom::WebViewContextMenuAction::kPasteAndMatchStyle:
      EditFrame(*frame, mojom::FrameEdit::kPasteAndMatchStyle);
      return;
    case mojom::WebViewContextMenuAction::kDelete:
      EditFrame(*frame, mojom::FrameEdit::kDelete);
      return;
    case mojom::WebViewContextMenuAction::kSelectAll:
      EditFrame(*frame, mojom::FrameEdit::kSelectAll);
      return;
    // Chrome also copies the unfiltered URL.
    case mojom::WebViewContextMenuAction::kCopyLinkAddress:
      CopyAddress(*frame, params.unfiltered_link_url);
      return;
    case mojom::WebViewContextMenuAction::kSaveLinkAs:
      SaveFrom(*frame, params.link_url, params, /*is_subresource=*/true);
      return;
    // The frame maps the root point to its own coordinates. See
    // RenderFrameHostImpl::TransformRootPointForContextMenuAction.
    case mojom::WebViewContextMenuAction::kCopyImage:
      frame->CopyImageAt(params.x, params.y);
      return;
    case mojom::WebViewContextMenuAction::kCopyMediaAddress:
      CopyAddress(*frame, params.src_url);
      return;
    // As in Chrome's ExecSaveAs: the renderer saves a canvas, or an image whose
    // URL was too large to send. Anything else is downloaded again.
    case mojom::WebViewContextMenuAction::kSaveMediaAs:
      if (params.media_type == blink::mojom::ContextMenuDataMediaType::kCanvas ||
          !params.src_url.is_valid()) {
        frame->SaveImageAt(params.x, params.y);
      } else {
        SaveFrom(*frame, params.src_url, params,
                 /*is_subresource=*/!params.is_image_media_plugin_document);
      }
      return;
    // As Chrome's ExecPictureInPicture: enters, or leaves when it is in.
    case mojom::WebViewContextMenuAction::kPictureInPicture: {
      const bool in_picture_in_picture =
          (params.media_flags &
           blink::ContextMenuData::kMediaPictureInPicture) != 0;
      frame->ExecuteMediaPlayerActionAtLocation(
          gfx::Point(params.x, params.y),
          blink::mojom::MediaPlayerAction(
              blink::mojom::MediaPlayerActionType::kPictureInPicture,
              /*enable=*/!in_picture_in_picture));
      return;
    }
    case mojom::WebViewContextMenuAction::kInspect:
      Inspector().Run(*frame, gfx::Point(params.x, params.y));
      return;
    case mojom::WebViewContextMenuAction::kAddToDictionary:
      DictionaryAdder().Run(*guest_contents_->GetBrowserContext(),
                            base::UTF16ToUTF8(params.misspelled_word));
      return;
  }
}

void WebViewGuest::ReplaceMisspelling(int32_t menu, const std::string& word) {
  CHECK(guest_contents_);
  if (!IsNewestContextMenu(menu)) {
    return;
  }
  if (!OffersSpellingFixes(*context_menu_params_)) {
    receiver_.ReportBadMessage(
        "domicile: a <webview> asked to replace a misspelling its context "
        "menu is not over.");
    return;
  }
  // The frame navigated away after the menu was drawn.
  content::RenderFrameHost* frame =
      content::RenderFrameHost::FromID(context_menu_frame_);
  if (frame == nullptr) {
    LOG(INFO) << "domicile: the page a <webview>'s context menu was for is "
                 "gone; dropping the misspelling's replacement.";
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s context menu replaced a misspelling.";
  // Chrome's menu does the same: the renderer replaces the word around the
  // selection it made for the menu.
  ReplaceMisspellingInFrame(*frame, word);
}

void WebViewGuest::RunContextMenuExtensionItem(int32_t menu, int32_t item) {
  CHECK(guest_contents_);
  if (!IsNewestContextMenu(menu)) {
    return;
  }
  // The document, not its frame: the item grants activeTab on the page, and a
  // frame may hold another document by now.
  content::RenderFrameHost* frame =
      context_menu_document_.AsRenderFrameHostIfValid();
  if (frame == nullptr || !frame->IsActive()) {
    LOG(INFO) << "domicile: the page a <webview>'s context menu was for is "
                 "gone; dropping the extension item.";
    return;
  }
  context_menu_extensions_->Run(item, *guest_contents_, *frame);
}

GuestExtensionKeywords* WebViewGuest::ExtensionKeywords() {
  CHECK(guest_contents_);
  if (!ShellMay(wire::Permission::kExtensions)) {
    return nullptr;
  }
  if (!extension_keywords_) {
    // //chrome sets it in StartDesk, with the window host.
    CHECK(!ExtensionKeywordsSlot().is_null());
    extension_keywords_ = ExtensionKeywordsSlot().Run(*guest_contents_);
  }
  return extension_keywords_.get();
}

void WebViewGuest::ListExtensionKeywords(
    ListExtensionKeywordsCallback callback) {
  GuestExtensionKeywords* keywords = ExtensionKeywords();
  std::move(callback).Run(
      keywords == nullptr ? std::vector<mojom::WebViewExtensionKeywordPtr>()
                          : keywords->List());
}

void WebViewGuest::SuggestFromExtension(const std::string& id,
                                        const std::string& text,
                                        SuggestFromExtensionCallback callback) {
  GuestExtensionKeywords* keywords = ExtensionKeywords();
  if (keywords == nullptr) {
    std::move(callback).Run(mojom::WebViewExtensionSuggestions::New());
  } else {
    keywords->Suggest(id, text, std::move(callback));
  }
}

void WebViewGuest::EnterToExtension(const std::string& id,
                                    const std::string& text) {
  if (GuestExtensionKeywords* keywords = ExtensionKeywords()) {
    keywords->Enter(id, text);
  }
}

void WebViewGuest::StopTypingToExtension() {
  if (GuestExtensionKeywords* keywords = ExtensionKeywords()) {
    keywords->Stop();
  }
}

bool WebViewGuest::IsNewestContextMenu(int32_t menu) {
  // The element only sends ids it received, so this is a bad message.
  if (menu <= 0 || menu > context_menu_id_) {
    receiver_.ReportBadMessage(
        "domicile: a <webview> answered a context menu it was never sent.");
    return false;
  }
  // A race: a newer menu was sent before the shell acted.
  if (menu != context_menu_id_) {
    LOG(INFO) << "domicile: a <webview>'s context menu was replaced before "
                 "the shell acted on it; dropping the action.";
    return false;
  }
  return true;
}

void WebViewGuest::PointerLeft() {
  pointer_inside_ = false;
  ReportTargetUrl(GURL());
  ReportTooltip();
}

void WebViewGuest::ExitPageFullscreen() {
  CHECK(guest_contents_);
  if (page_fullscreen_) {
    guest_contents_->ExitFullscreen(/*will_cause_resize=*/true);
  }
}

void WebViewGuest::Inspect() {
  CHECK(guest_contents_);
  Inspector().Run(*guest_contents_->GetPrimaryMainFrame(), std::nullopt);
}

void WebViewGuest::Print() {
  CHECK(guest_contents_);
  Printer().Run(*guest_contents_);
}

void WebViewGuest::SavePage() {
  CHECK(guest_contents_);
  guest_contents_->OnSavePage();
}

void StoreSitePermission(content::BrowserContext& context,
                         const GURL& site,
                         mojom::WebViewPermission permission,
                         mojom::WebViewPermissionSetting setting) {
  permissions::PermissionsClient* client =
      permissions::PermissionsClient::Get();
  StoreSitePermission(*client->GetSettingsMap(&context),
                      *client->GetPermissionDecisionAutoBlocker(&context), site,
                      permission, setting);
}

void WebViewGuest::SetSitePermission(
    mojom::WebViewPermission permission,
    mojom::WebViewPermissionSetting setting) {
  CHECK(guest_contents_);
  const GURL site =
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin().GetURL();
  // The shell sends what it last saw, and the page may have navigated since.
  if (!HasSitePermissions(site)) {
    LOG(WARNING) << "domicile: the shell set a site permission for a page "
                    "with no site; it is dropped.";
    return;
  }
  // What it could not answer, it cannot answer ahead of time either.
  if (setting == mojom::WebViewPermissionSetting::kAllow &&
      !may_.Run(wire::Permission::kAppRequests)) {
    LOG(WARNING) << "domicile: the shell allowed a site a permission, and may "
                    "not answer what is asked of the user; it is dropped.";
    return;
  }
  StoreSitePermission(*guest_contents_->GetBrowserContext(), site, permission,
                      setting);
}

namespace {

AdBlockingMode ModeOf(mojom::WebViewAdBlocking mode) {
  switch (mode) {
    case mojom::WebViewAdBlocking::kStandard:
      return AdBlockingMode::kStandard;
    case mojom::WebViewAdBlocking::kStrict:
      return AdBlockingMode::kStrict;
    case mojom::WebViewAdBlocking::kOff:
      return AdBlockingMode::kOff;
  }
}

std::optional<AdBlockingMode> ModeOf(
    std::optional<mojom::WebViewAdBlocking> mode) {
  if (!mode.has_value()) {
    return std::nullopt;
  }
  return ModeOf(*mode);
}

mojom::WebViewAdBlocking WireModeOf(AdBlockingMode mode) {
  switch (mode) {
    case AdBlockingMode::kStandard:
      return mojom::WebViewAdBlocking::kStandard;
    case AdBlockingMode::kStrict:
      return mojom::WebViewAdBlocking::kStrict;
    case AdBlockingMode::kOff:
      return mojom::WebViewAdBlocking::kOff;
  }
}

PageProtection ProtectionOf(mojom::WebViewProtection protection) {
  switch (protection) {
    case mojom::WebViewProtection::kHideDeviceDetails:
      return PageProtection::kHideDeviceDetails;
    case mojom::WebViewProtection::kRemoveTrackingFromLinks:
      return PageProtection::kRemoveTrackingFromLinks;
    case mojom::WebViewProtection::kHideCookieBanners:
      return PageProtection::kHideCookieBanners;
    case mojom::WebViewProtection::kBlockPopups:
      return PageProtection::kBlockPopups;
  }
}

mojom::WebViewProtection WireProtectionOf(PageProtection protection) {
  switch (protection) {
    case PageProtection::kHideDeviceDetails:
      return mojom::WebViewProtection::kHideDeviceDetails;
    case PageProtection::kRemoveTrackingFromLinks:
      return mojom::WebViewProtection::kRemoveTrackingFromLinks;
    case PageProtection::kHideCookieBanners:
      return mojom::WebViewProtection::kHideCookieBanners;
    case PageProtection::kBlockPopups:
      return mojom::WebViewProtection::kBlockPopups;
  }
}

mojom::WebViewPopupBlockReason WireReasonOf(BlockedPopup::Reason reason) {
  switch (reason) {
    case BlockedPopup::Reason::kNoClick:
      return mojom::WebViewPopupBlockReason::kNoClick;
    case BlockedPopup::Reason::kAdPopup:
      return mojom::WebViewPopupBlockReason::kAdPopup;
    case BlockedPopup::Reason::kPopunder:
      return mojom::WebViewPopupBlockReason::kPopunder;
    case BlockedPopup::Reason::kTabUnder:
      return mojom::WebViewPopupBlockReason::kTabUnder;
  }
}

// On, off or the site's or profile's, in a log line.
std::string_view OnOffName(std::optional<bool> on, std::string_view otherwise) {
  if (!on.has_value()) {
    return otherwise;
  }
  return *on ? "on" : "off";
}

mojom::WebViewAdBlockingSetFor WireSetForOf(AdBlockingSetFor set_for) {
  switch (set_for) {
    case AdBlockingSetFor::kProfile:
      return mojom::WebViewAdBlockingSetFor::kProfile;
    case AdBlockingSetFor::kSite:
      return mojom::WebViewAdBlockingSetFor::kSite;
    case AdBlockingSetFor::kWindow:
      return mojom::WebViewAdBlockingSetFor::kWindow;
  }
}

}  // namespace

void WebViewGuest::SetAdBlockingForSite(
    std::optional<mojom::WebViewAdBlocking> mode) {
  CHECK(guest_contents_);
  const std::string site = PagePrivacy::FromWebContents(guest_contents_)->site();
  // The shell sends what it last saw, and the page may have navigated since.
  if (site.empty()) {
    LOG(WARNING) << "domicile: the shell set ad blocking for a page with no "
                    "site; it is dropped.";
    return;
  }
  VLOG(1) << "domicile: ad blocking for " << site << " is now "
          << (mode.has_value() ? AdBlockingModeName(ModeOf(*mode))
                               : "the profile's");
  SetSiteAdBlocking(
      *user_prefs::UserPrefs::Get(guest_contents_->GetBrowserContext()), site,
      ModeOf(mode));
}

void WebViewGuest::SetAdBlockingForWindow(
    std::optional<mojom::WebViewAdBlocking> mode) {
  CHECK(guest_contents_);
  VLOG(1) << "domicile: ad blocking in browser window " << window_id_
          << " is now "
          << (mode.has_value() ? AdBlockingModeName(ModeOf(*mode))
                               : "its site's");
  PagePrivacy::FromWebContents(guest_contents_)->SetForWindow(ModeOf(mode));
}

void WebViewGuest::SetProtectionForSite(mojom::WebViewProtection protection,
                                        std::optional<bool> on) {
  CHECK(guest_contents_);
  const std::string site =
      PagePrivacy::FromWebContents(guest_contents_)->site();
  // The shell sends what it last saw, and the page may have navigated since.
  if (site.empty()) {
    LOG(WARNING) << "domicile: the shell set a protection for a page with no "
                    "site; it is dropped.";
    return;
  }
  const PageProtection own = ProtectionOf(protection);
  VLOG(1) << "domicile: " << PageProtectionName(own) << " for " << site
          << " is now " << OnOffName(on, "the profile's");
  SetSiteProtection(
      *user_prefs::UserPrefs::Get(guest_contents_->GetBrowserContext()), site,
      own, on);
}

void WebViewGuest::SetProtectionForWindow(mojom::WebViewProtection protection,
                                          std::optional<bool> on) {
  CHECK(guest_contents_);
  const PageProtection own = ProtectionOf(protection);
  VLOG(1) << "domicile: " << PageProtectionName(own) << " in browser window "
          << window_id_ << " is now " << OnOffName(on, "its site's");
  PagePrivacy::FromWebContents(guest_contents_)->SetForWindow(own, on);
}

void WebViewGuest::HideElement(const std::string& selector,
                               const std::string& name) {
  CHECK(guest_contents_);
  // The element refuses an empty selector, so only a broken renderer sends one.
  if (selector.empty()) {
    receiver_.ReportBadMessage("domicile: hid an element by no selector");
    return;
  }
  const std::string site =
      PagePrivacy::FromWebContents(guest_contents_)->site();
  // The shell sends what it last saw, and the page may have navigated since.
  if (site.empty()) {
    LOG(WARNING) << "domicile: the shell hid an element of a page with no "
                    "site; it is dropped.";
    return;
  }
  VLOG(1) << "domicile: hiding " << selector << " on " << site;
  HideOnSite(*user_prefs::UserPrefs::Get(guest_contents_->GetBrowserContext()),
             site, {.selector = selector, .name = name});
}

void WebViewGuest::ShowElement(const std::string& selector) {
  CHECK(guest_contents_);
  const std::string site =
      PagePrivacy::FromWebContents(guest_contents_)->site();
  if (site.empty()) {
    LOG(WARNING) << "domicile: the shell showed an element of a page with no "
                    "site again; it is dropped.";
    return;
  }
  VLOG(1) << "domicile: showing " << selector << " again on " << site;
  ShowOnSite(*user_prefs::UserPrefs::Get(guest_contents_->GetBrowserContext()),
             site, selector);
}

void WebViewGuest::OpenBlockedPopup(int32_t id) {
  CHECK(guest_contents_);
  // The shell sends what it last saw, and the page may have navigated since.
  std::optional<BlockedPopup> popup =
      PagePrivacy::FromWebContents(guest_contents_)->TakeBlockedPopup(id);
  if (!popup.has_value()) {
    LOG(WARNING) << "domicile: the shell opened blocked popup " << id
                 << ", which the page no longer lists; it is dropped.";
    return;
  }
  // guard-popup-blocking.sh greps for this.
  LOG(INFO) << "domicile: the shell opened what popup blocking stopped: "
            << popup->url.possibly_invalid_spec();
  if (popup->page_went()) {
    // The user's, as Navigate.
    agent_site_.reset();
    // Where the page itself was going, as a click on a link would take it.
    content::NavigationController::LoadURLParams params(popup->url);
    params.referrer = popup->referrer;
    params.initiator_origin = popup->initiator_origin;
    params.transition_type = ui::PAGE_TRANSITION_LINK;
    params.is_renderer_initiated = false;
    guest_contents_->GetController().LoadURLWithParams(params);
  } else {
    // A window of its own, as the user opening a link in one: with no
    // opener, which a page's script can no longer reach.
    ReportNewWindow(popup->url,
                    {.referrer = popup->referrer,
                     .initiator_origin = popup->initiator_origin},
                    /*behind=*/false);
  }
}

void WebViewGuest::ListMediaDevices(ListMediaDevicesCallback callback) {
  CHECK(guest_contents_);
  Media().WhenDevicesListed(base::BindOnce(
      [](base::WeakPtr<WebViewGuest> guest, ListMediaDevicesCallback callback) {
        // A guest gone since closed its pipe, which drops the callback.
        if (guest && guest->guest_contents_) {
          std::move(callback).Run(Media().ListDevices(
              *guest->guest_contents_->GetBrowserContext()));
        }
      },
      weak_factory_.GetWeakPtr(), std::move(callback)));
}

void WebViewGuest::SetMediaDevice(mojom::WebViewMediaDeviceKind kind,
                                  const std::string& id,
                                  SetMediaDeviceCallback callback) {
  CHECK(guest_contents_);
  Media().WhenDevicesListed(base::BindOnce(
      [](base::WeakPtr<WebViewGuest> guest, mojom::WebViewMediaDeviceKind kind,
         const std::string& id, SetMediaDeviceCallback callback) {
        // A guest gone since closed its pipe, which drops the callback.
        if (guest && guest->guest_contents_) {
          const base::expected<void, std::string> preferred =
              Media().PreferDevice(*guest->guest_contents_->GetBrowserContext(),
                                   kind, id);
          std::move(callback).Run(preferred.has_value()
                                      ? std::nullopt
                                      : std::make_optional(preferred.error()));
        }
      },
      weak_factory_.GetWeakPtr(), kind, id, std::move(callback)));
}

void WebViewGuest::CopyAddress(content::RenderFrameHost& frame,
                               const GURL& url) {
  content::DomicileCopyTextFrom(frame, base::UTF8ToUTF16(url.spec()));
}

void WebViewGuest::SaveFrom(content::RenderFrameHost& frame,
                            const GURL& url,
                            const content::ContextMenuParams& params,
                            bool is_subresource) {
  // Match Chrome's referrer and Accept header, which some sites check.
  net::HttpRequestHeaders headers;
  if (params.media_type == blink::mojom::ContextMenuDataMediaType::kImage) {
    headers.SetHeaderIfMissing(net::HttpRequestHeaders::kAccept,
                               blink::network_utils::ImageAcceptHeader());
  }
  guest_contents_->SaveFrameWithHeaders(
      url,
      content::Referrer::SanitizeForRequest(
          url, content::Referrer(params.frame_url.GetAsReferrer(),
                                 params.referrer_policy)),
      headers.ToString(), params.suggested_filename, &frame, is_subresource);
}

void WebViewGuest::RunFileChooser(
    content::RenderFrameHost* render_frame_host,
    scoped_refptr<content::FileSelectListener> listener,
    const blink::mojom::FileChooserParams& params) {
  // Logged before asking; the upload guard greps for it.
  LOG(INFO) << "domicile: a <webview>'s page asked for a file; asking the "
               "shell.";

  const url::Origin origin = render_frame_host->GetLastCommittedOrigin();
  // Blink clears `default_file_name` except for saves, and it names no folder.
  std::vector<std::string> accept = AcceptedExtensions(params.accept_types);
  std::string suggested_name = SuggestedName(params.default_file_name);
  const base::FilePath folder =
      Host().LastPickedFolder(*guest_contents_->GetBrowserContext());
  if (folder.empty()) {
    AskForPageFiles(origin, std::move(listener), params.mode,
                    std::move(accept), std::move(suggested_name), folder);
    return;
  }
  // The folder may be gone since, as an unplugged drive's is.
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock()},
      base::BindOnce(&base::DirectoryExists, folder),
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, const url::Origin& origin,
             scoped_refptr<content::FileSelectListener> listener,
             blink::mojom::FileChooserParams::Mode mode,
             std::vector<std::string> accept, std::string suggested_name,
             const base::FilePath& folder, bool exists) {
            if (!guest || !guest->guest_contents_) {
              listener->FileSelectionCanceled();
              return;
            }
            guest->AskForPageFiles(origin, std::move(listener), mode,
                                   std::move(accept),
                                   std::move(suggested_name),
                                   exists ? folder : base::FilePath());
          },
          weak_factory_.GetWeakPtr(), origin, std::move(listener), params.mode,
          std::move(accept), std::move(suggested_name), folder));
}

void WebViewGuest::AskForPageFiles(
    const url::Origin& origin,
    scoped_refptr<content::FileSelectListener> listener,
    blink::mojom::FileChooserParams::Mode mode,
    std::vector<std::string> accept,
    std::string suggested_name,
    const base::FilePath& folder) {
  // The folder is the user's: an agent is not told it, and does not move it.
  std::string start;
  base::OnceCallback<void(const base::FilePath&)> picked = base::DoNothing();
  if (!agent_drove_last_) {
    start = folder.AsUTF8Unsafe();
    picked = base::BindOnce(&WebViewGuest::RememberPickedFolder,
                            weak_factory_.GetWeakPtr());
  }
  AskForFiles(origin, AsWebViewFileChooserMode(mode), std::move(accept), {},
              std::move(suggested_name), std::move(start),
              base::BindOnce(&FilesChosen, std::move(listener), mode,
                             std::move(picked)));
}

void WebViewGuest::RememberPickedFolder(const base::FilePath& folder) {
  if (guest_contents_) {
    Host().SetLastPickedFolder(*guest_contents_->GetBrowserContext(), folder);
  }
}

void WebViewGuest::EnumerateDirectory(
    content::WebContents* web_contents,
    scoped_refptr<content::FileSelectListener> listener,
    const base::FilePath& path) {
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock()}, base::BindOnce(&FilesUnder, path),
      base::BindOnce(&FolderRead, std::move(listener), path));
}

void WebViewGuest::NavigationStateChanged(
    content::WebContents* source,
    content::InvalidateTypes changed_flags) {
  ReportHistory();
  // URL changes also arrive here. See the header for why the flags are
  // ignored.
  ReportPage();
  if (changed_flags & content::INVALIDATE_TYPE_URL) {
    address_known_ = true;
    if (guest_contents_->GetController().IsInitialNavigation()) {
      first_address_.Notify();
    }
  }
  // Zoom is per site, so navigation can change it.
  ReportZoom();
  ReportRenderProcess();
}

base::CallbackListSubscription WebViewGuest::OnFirstAddress(
    base::RepeatingClosure changed) {
  return first_address_.Add(std::move(changed));
}

void WebViewGuest::DidChangeVisibleSecurityState() {
  ReportPage();
}

void WebViewGuest::LoadingStateChanged(content::WebContents* source,
                                       bool should_show_loading_ui) {
  ReportLoading(should_show_loading_ui);
}

void WebViewGuest::UpdateTargetURL(content::WebContents* source,
                                   const GURL& url) {
  renderer_target_url_ = url;
  ReportTargetUrl(url);
}

bool WebViewGuest::PreHandleMouseEvent(content::WebContents* source,
                                       const blink::WebMouseEvent& event) {
  // Any other mouse event means the pointer is over the page.
  pointer_inside_ =
      event.GetType() != blink::WebInputEvent::Type::kMouseLeave;
  pointer_ = gfx::ToFlooredPoint(event.PositionInWidget());
  ReportTargetUrl(pointer_inside_ ? renderer_target_url_ : GURL());
  // A press hides the tooltip until the page shows another, as Chrome's does.
  if (event.GetType() == blink::WebInputEvent::Type::kMouseDown) {
    tooltip_.clear();
  }
  ReportTooltip();
  // The page still gets the event.
  return false;
}

void WebViewGuest::DomicileMouseEventTo(content::WebContents* source,
                                        content::RenderWidgetHost* widget) {
  const int process = widget->GetProcess()->GetDeprecatedID();
  const int routing = widget->GetRoutingID();
  if (process == pointer_process_ && routing == pointer_routing_) {
    return;
  }
  pointer_process_ = process;
  pointer_routing_ = routing;
  // PreHandleMouseEvent, next, reports it.
  tooltip_.clear();
}

namespace {

// The most of a page's description or tooltip that is sent to the shell, about
// as much as content keeps of a title.
constexpr size_t kMostTextBytes = 4096;

std::string CutToSend(std::string_view text) {
  return std::string(base::TruncateUTF8ToByteSize(text, kMostTextBytes));
}

}  // namespace

bool WebViewGuest::DomicileTooltip(content::WebContents* source,
                                   content::RenderWidgetHost* widget,
                                   const std::u16string& text) {
  // Chrome draws none from a widget the pointer is not over either.
  if (widget != PointerWidget()) {
    return true;
  }
  tooltip_ = CutToSend(base::UTF16ToUTF8(text.substr(0, kMostTextBytes)));
  ReportTooltip();
  return true;
}

void WebViewGuest::ReportTooltip() {
  // Report only changes; every mouse event calls this. The position is where
  // the tooltip appeared, so moving under one tooltip sends nothing.
  if (TooltipNow() == reported_tooltip_) {
    tooltip_delay_.Stop();
    tooltip_waits_since_ = base::TimeTicks();
  } else if (TooltipNow().empty() || !reported_tooltip_.empty()) {
    tooltip_delay_.Stop();
    tooltip_waits_since_ = base::TimeTicks();
    SendTooltip();
  } else if (!tooltip_delay_.IsRunning()) {
    tooltip_waits_since_ = base::TimeTicks::Now();
    // Unretained: the timer is a member, so it never runs after this is gone.
    tooltip_delay_.Start(FROM_HERE, kTooltipDelay,
                         base::BindOnce(&WebViewGuest::SendTooltip,
                                        base::Unretained(this)));
  }
}

const std::string& WebViewGuest::TooltipNow() const {
  // A frame's widget can go away under its tooltip, and its tooltip with it.
  return pointer_inside_ && PointerWidget() != nullptr ? tooltip_
                                                       : base::EmptyString();
}

content::RenderWidgetHost* WebViewGuest::PointerWidget() const {
  content::RenderWidgetHost* widget =
      content::RenderWidgetHost::FromID(pointer_process_, pointer_routing_);
  // A crashed frame keeps its widget and loses its view. So does the page, and
  // a widget of the page before it can still be there.
  return widget != nullptr && widget->GetView() != nullptr &&
                 guest_contents_->GetPrimaryMainFrame()->GetView() != nullptr
             ? widget
             : nullptr;
}

void WebViewGuest::SendTooltip() {
  const std::string& tooltip = TooltipNow();
  if (tooltip == reported_tooltip_) {
    return;
  }
  reported_tooltip_ = tooltip;
  // Where the pointer is now, which is where Chrome shows it after its delay.
  const gfx::Point at =
      tooltip.empty() ? gfx::Point() : PointerInPage(*PointerWidget());
  // Measured here, where the delay is kept: a reading taken outside the
  // browser also counts the time it took to move the pointer.
  const base::TimeDelta waited =
      tooltip_waits_since_.is_null()
          ? base::TimeDelta()
          : base::TimeTicks::Now() - tooltip_waits_since_;
  tooltip_waits_since_ = base::TimeTicks();
  VLOG(1) << "domicile: a <webview> reports the tooltip \"" << tooltip
          << "\" at " << at.x() << "," << at.y() << ", "
          << waited.InMilliseconds() << " ms after the page named it";
  client_->TooltipChanged(tooltip, at.x(), at.y());
}

gfx::Point WebViewGuest::PointerInPage(
    content::RenderWidgetHost& widget) const {
  // The widget just drew a tooltip in the page.
  CHECK(widget.GetView());
  return InPage(*widget.GetView(), pointer_);
}

gfx::Point WebViewGuest::InPage(content::RenderWidgetHostView& view,
                                const gfx::Point& point) const {
  CHECK(guest_contents_);
  // The main frame's view is the element's box. The root is the shell's page,
  // which the element is somewhere in.
  content::RenderWidgetHostView* page =
      guest_contents_->GetPrimaryMainFrame()->GetView();
  CHECK(page);
  return gfx::ToFlooredPoint(page->TransformRootPointToViewCoordSpace(
      view.TransformPointToRootCoordSpaceF(gfx::PointF(point))));
}

bool WebViewGuest::ShowRepostFormWarningDialog(content::WebContents* source) {
  CHECK(guest_contents_);
  // Reset first: the last question's no would cancel this reload too.
  resend_answered_.Reset(base::BindOnce(
      [](WebViewGuest* guest, bool accepted, int, std::string) {
        if (!guest->guest_contents_) {
          return;
        }
        // Continue does nothing if a navigation replaced the reload.
        content::NavigationController& history =
            guest->guest_contents_->GetController();
        if (accepted) {
          history.ContinuePendingReload();
        } else {
          history.CancelPendingReload();
        }
      },
      // Canceled with this.
      base::Unretained(this)));
  WithdrawPrompt(resend_prompt_);
  resend_prompt_ = AskPrompt(
      mojom::WebViewPrompt::New(
          mojom::WebViewPromptKind::kResendForm,
          guest_contents_->GetPrimaryMainFrame()
              ->GetLastCommittedOrigin()
              .GetURL(),
          base::UTF16ToUTF8(guest_contents_->GetTitle()),
          std::vector<std::string>(), std::string()),
      resend_answered_.callback());
  return true;
}

void WebViewGuest::RendererUnresponsive(
    content::WebContents* source,
    content::RenderWidgetHost* render_widget_host,
    base::RepeatingClosure hang_monitor_restarter) {
  CHECK(guest_contents_);
  // Content asks again while it stays hung; one question is enough.
  if (unresponsive_prompt_ != 0) {
    return;
  }
  const int id = AskPrompt(
      mojom::WebViewPrompt::New(
          mojom::WebViewPromptKind::kUnresponsive,
          guest_contents_->GetPrimaryMainFrame()
              ->GetLastCommittedOrigin()
              .GetURL(),
          base::UTF16ToUTF8(guest_contents_->GetTitle()),
          std::vector<std::string>(), std::string()),
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest,
             content::ChildProcessId process,
             base::RepeatingClosure hang_monitor_restarter, bool accepted,
             int, std::string) {
            // Withdrawn because the page responded: nothing to do.
            if (!guest || guest->unresponsive_prompt_ == 0) {
              return;
            }
            guest->unresponsive_prompt_ = 0;
            content::RenderProcessHost* host =
                content::RenderProcessHost::FromID(process);
            if (accepted && host) {
              // As Chrome's "Exit page" does. The element then reports the
              // page as crashed.
              host->Shutdown(content::RESULT_CODE_HUNG);
            } else {
              // Waits, and asks again if it stays hung.
              hang_monitor_restarter.Run();
            }
          },
          weak_factory_.GetWeakPtr(), render_widget_host->GetProcess()->GetID(),
          std::move(hang_monitor_restarter)));
  unresponsive_prompt_ = id;
  unresponsive_widget_ = {render_widget_host->GetProcess()->GetDeprecatedID(),
                          render_widget_host->GetRoutingID()};
}

void WebViewGuest::RendererResponsive(
    content::WebContents* source,
    content::RenderWidgetHost* render_widget_host) {
  WithdrawUnresponsivePrompt();
}

void WebViewGuest::RenderFrameDeleted(
    content::RenderFrameHost* render_frame_host) {
  // An iframe taken out, or a renderer that crashed: its document may still be
  // there.
  std::erase_if(screen_asks_, [render_frame_host](const auto& entry) {
    return entry.second.document.AsRenderFrameHostIfValid() ==
           render_frame_host;
  });
  if (unresponsive_prompt_ == 0) {
    return;
  }
  // A widget that is gone never responds.
  content::RenderWidgetHost* widget = render_frame_host->GetRenderWidgetHost();
  if (unresponsive_widget_ ==
      std::pair(widget->GetProcess()->GetDeprecatedID(),
                widget->GetRoutingID())) {
    WithdrawUnresponsivePrompt();
  }
}

void WebViewGuest::WithdrawUnresponsivePrompt() {
  // Cleared first, so the prompt's answer does not restart the hang monitor.
  const int id = unresponsive_prompt_;
  unresponsive_prompt_ = 0;
  WithdrawPrompt(id);
}

void WebViewGuest::ReportTargetUrl(const GURL& url) {
  // Report only changes; content also clears it on every navigation, and every
  // mouse event calls this.
  if (url != reported_target_url_) {
    reported_target_url_ = url;
    client_->TargetUrlChanged(url);
    if (app_page_) {
      app_page_->TargetUrlChanged(url);
    }
  }
}

void WebViewGuest::ReportHistory() {
  CHECK(guest_contents_);

  content::NavigationController& history = guest_contents_->GetController();
  const bool can_go_back = history.CanGoBack();
  const bool can_go_forward = history.CanGoForward();

  // Report only changes; title and favicon updates also call this.
  if (can_go_back != reported_can_go_back_ ||
      can_go_forward != reported_can_go_forward_) {
    reported_can_go_back_ = can_go_back;
    reported_can_go_forward_ = can_go_forward;
    client_->HistoryChanged(can_go_back, can_go_forward);
  }
}

void WebViewGuest::ReportPage() {
  CHECK(guest_contents_);

  // `GetVisibleSecurityState` also reads the visible entry, so the address and
  // the level describe the same page. Never null for a live WebContents.
  content::NavigationEntry* entry =
      guest_contents_->GetController().GetVisibleEntry();

  // The virtual URL is what browsers display (e.g. `view-source:` rewrites).
  const GURL url = entry->GetVirtualURL();

  const std::unique_ptr<security_state::VisibleSecurityState> state =
      security_state::GetVisibleSecurityState(guest_contents_);
  const mojom::WebViewSecurity security =
      AsWebViewSecurity(security_state::GetSecurityLevel(*state));

  // Report only changes; both callers fire for unrelated updates too.
  if (url != reported_url_ || security != reported_security_) {
    reported_url_ = url;
    reported_security_ = security;
    client_->PageChanged(url, security);
  }
}

void WebViewGuest::ReportLoading(bool should_show_loading_ui) {
  CHECK(guest_contents_);

  // As in Chrome: the flag says whether this kind of load shows a spinner, and
  // IsLoading() says whether a load is in progress. The flag alone stays set
  // after the load finishes.
  const bool loading = guest_contents_->IsLoading() && should_show_loading_ui;

  // Report only changes.
  if (loading != reported_loading_) {
    reported_loading_ = loading;
    client_->LoadingChanged(loading);
  }
}

void WebViewGuest::ReportLoadProgress(double progress) {
  if (progress != reported_load_progress_) {
    reported_load_progress_ = progress;
    client_->LoadProgressChanged(progress);
  }
}

void WebViewGuest::DidUpdateFaviconURL(
    content::RenderFrameHost* render_frame_host,
    const std::vector<blink::mojom::FaviconURLPtr>& candidates,
    blink::mojom::FaviconUpdateReason reason) {
  // Report only changes; scripts touching any head link trigger this.
  std::vector<GURL> icons = FaviconsBestFirst(candidates);
  if (icons == linked_favicons_) {
    return;
  }
  const bool same = ShowsSameFavicon(linked_favicons_, icons, favicon_shown_);
  linked_favicons_ = std::move(icons);
  if (!same) {
    favicon_reports_.Changed();
  }
}

void WebViewGuest::ReportLinkedFavicon() {
  favicon_reads_.InvalidateWeakPtrs();
  ReadFavicon(0);
}

void WebViewGuest::ReadFavicon(size_t index) {
  CHECK(guest_contents_);
  favicon_shown_ = index;
  if (index >= linked_favicons_.size()) {
    ReportFavicon(GURL());
  } else {
    // The guest's page may load it. The shell loads only from the origins it
    // names, and an extension's resources only when they are web accessible.
    guest_contents_->DownloadImage(
        linked_favicons_[index], /*is_favicon=*/true,
        /*preferred_size=*/gfx::Size(kFaviconPixels, kFaviconPixels),
        /*max_bitmap_size=*/kFaviconPixels, /*bypass_cache=*/false,
        base::BindOnce(&WebViewGuest::FaviconRead,
                       favicon_reads_.GetWeakPtr()));
  }
}

void WebViewGuest::FaviconRead(int id,
                               int http_status_code,
                               const GURL& image_url,
                               const std::vector<SkBitmap>& bitmaps,
                               const std::vector<gfx::Size>& sizes) {
  const SkBitmap* largest = LargestFavicon(bitmaps);
  if (largest == nullptr) {
    ReadFavicon(favicon_shown_ + 1);
  } else {
    scoped_refptr<base::RefCountedMemory> png =
        gfx::Image::CreateFrom1xBitmap(*largest).As1xPNGBytes();
    ReportFavicon(GURL(PngAsDataUrl(base::span<const uint8_t>(*png))));
  }
}

void WebViewGuest::ReportFavicon(const GURL& icon) {
  if (icon != reported_favicon_) {
    reported_favicon_ = icon;
    client_->FaviconChanged(icon);
  }
}

void WebViewGuest::DOMContentLoaded(
    content::RenderFrameHost* render_frame_host) {
  if (render_frame_host != guest_contents_->GetPrimaryMainFrame()) {
    return;
  }
  description_reads_.Changed();
  if (!login_callback_) {
    return;
  }
  // The form did not load, or the element was sent elsewhere, which is blocked.
  if (render_frame_host->IsErrorDocument()) {
    AnswerLogin(nullptr);
  } else if (render_frame_host->GetLastCommittedURL() == login_page_->url) {
    BindLoginAgent(*render_frame_host, login_page_frame_);
    login_page_frame_->NextLogin(mojo::WrapCallbackWithDefaultInvokeIfNotRun(
        base::BindOnce(&WebViewGuest::AnswerLogin, weak_factory_.GetWeakPtr()),
        nullptr));
  }
}

void WebViewGuest::DidStopLoading() {
  // The load was stopped, or never reached the form's page.
  if (!login_page_frame_.is_bound()) {
    AnswerLogin(nullptr);
  }
}

void WebViewGuest::PrimaryMainFrameRenderProcessGone(
    base::TerminationStatus status) {
  AnswerLogin(nullptr);
}

void WebViewGuest::TitleWasSetForMainFrame(
    content::RenderFrameHost* render_frame_host) {
  if (render_frame_host == guest_contents_->GetPrimaryMainFrame()) {
    description_reads_.Changed();
  }
}

namespace {

// The warning Chrome's interstitial helper holds for `contents`' page, or
// null.
security_interstitials::SecurityInterstitialPage* WarningOf(
    content::WebContents& contents) {
  auto* helper =
      security_interstitials::SecurityInterstitialTabHelper::FromWebContents(
          &contents);
  return helper ? helper->GetBlockingPageForFrame(
                      contents.GetPrimaryMainFrame()->GetFrameTreeNodeId())
                : nullptr;
}

}  // namespace

// The user asked for the page again, from the shell.
void WebViewGuest::DidStartNavigation(
    content::NavigationHandle* navigation_handle) {
  if (navigation_handle->IsInPrimaryMainFrame() &&
      !navigation_handle->IsRendererInitiated()) {
    own_sign_in_refused_ = false;
  }
}

void WebViewGuest::DidFinishNavigation(
    content::NavigationHandle* navigation_handle) {
  if (navigation_handle->IsInPrimaryMainFrame() &&
      navigation_handle->HasCommitted()) {
    moved_page_returning_ = false;
  }
  if (navigation_handle->IsInPrimaryMainFrame() && moved_page_unloaded_) {
    if (navigation_handle->HasCommitted()) {
      moved_page_unloaded_ = false;
      moved_page_profile_.clear();
    } else {
      // Posted: the navigation lets go of its pending entry after this.
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(&WebViewGuest::LoadMovedPage,
                                    weak_factory_.GetWeakPtr()));
    }
  }
  // Any frame's: an iframe asks for itself.
  EndLeftScreenAsks();
  if (!navigation_handle->IsInPrimaryMainFrame() ||
      !navigation_handle->HasCommitted() ||
      navigation_handle->IsSameDocument()) {
    return;
  }
  // The user took the page elsewhere, which ends the hold: their next page may
  // send them on. An about:blank with the site's origin is still on it.
  if (agent_site_.has_value() &&
      !IsOnAgentSite(*agent_site_, navigation_handle->GetURL()) &&
      !agent_site_->IsSameOriginWith(
          navigation_handle->GetRenderFrameHost()->GetLastCommittedOrigin())) {
    agent_site_.reset();
  }
  if (!navigation_handle->IsErrorPage()) {
    ReportPageFailure(nullptr);
    return;
  }
  const net::HttpResponseHeaders* headers =
      navigation_handle->GetResponseHeaders();
  // Posted: the interstitial helper, which may have attached after this
  // observer, takes the warning in its own DidFinishNavigation.
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(
          static_cast<void (WebViewGuest::*)(GURL, int, int)>(
              &WebViewGuest::ReportPageFailure),
          weak_factory_.GetWeakPtr(), navigation_handle->GetURL(),
          static_cast<int>(navigation_handle->GetNetErrorCode()),
          headers ? headers->response_code() : 0));
}

void WebViewGuest::ReportPageFailure(GURL url,
                                     int net_error,
                                     int http_status) {
  using Kind = mojom::WebViewPageFailureKind;
  auto failure = mojom::WebViewPageFailure::New();
  failure->url = std::move(url);
  failure->error = net::ErrorToShortString(net_error);
  security_interstitials::SecurityInterstitialPage* warning =
      WarningOf(*guest_contents_);
  if (net::IsCertificateError(net_error)) {
    failure->kind = Kind::kCertificate;
    // Only Chrome's certificate page may be passed, and only when the error
    // allows it (patch 0180's overridable()). Never an Electron app's: the app
    // answers for its certificates.
    failure->can_proceed =
        !is_app_page() && warning &&
        warning->GetTypeForTesting() == SSLBlockingPage::kTypeForTesting &&
        static_cast<SSLBlockingPage*>(warning)->overridable();
  } else if (warning) {
    failure->kind = Kind::kWarning;
    failure->can_proceed = true;
  } else if (net_error == net::ERR_HTTP_RESPONSE_CODE_FAILURE) {
    failure->kind = Kind::kHttp;
    failure->http_status = http_status;
  } else {
    failure->kind = Kind::kNetwork;
  }
  // Logged for the error page guard.
  LOG(INFO) << "domicile: a <webview>'s page failed to load ("
            << failure->kind << ", " << failure->error
            << "); the shell draws it.";
  ReportPageFailure(std::move(failure));
}

void WebViewGuest::ReportPageFailure(mojom::WebViewPageFailurePtr failure) {
  if (failure.Equals(reported_page_failure_)) {
    return;
  }
  reported_page_failure_ = failure.Clone();
  client_->PageFailureChanged(std::move(failure));
}

void WebViewGuest::ProceedPastWarning() {
  CHECK(guest_contents_);
  if (!reported_page_failure_ || !reported_page_failure_->can_proceed) {
    return;
  }
  if (security_interstitials::SecurityInterstitialPage* warning =
          WarningOf(*guest_contents_)) {
    LOG(INFO) << "domicile: a <webview>'s page is loaded past its warning.";
    warning->CommandReceived(
        base::NumberToString(security_interstitials::CMD_PROCEED));
  }
}

void WebViewGuest::PrimaryPageChanged(content::Page& page) {
  client_->DocumentChanged();
  ApplySiteMuted();
  // Picking and outlining go on in the next page, if the shell may read it.
  if (element_picker_ && element_picker_->IsFollowing() &&
      !may_.Run(ReadingThePage())) {
    StopFollowing();
  }
  // A cross-site page has a main frame, and frame sink, of its own.
  if (!full_frame_rate_) {
    UnfocusedWebViews::Get().Track(this, page.GetMainDocument().GetGlobalId(),
                                   OwnerGuest());
  }
  EnableAutoResize();
  if (page_places_) {
    page_places_->PageChanged();
  }
  EndFind();
  WithdrawUnresponsivePrompt();
  // The new page's own reload may be pending by the time the no arrives.
  resend_answered_.Cancel();
  for (const int id : std::exchange(page_prompts_, {})) {
    WithdrawPrompt(id);
  }
  // As Chrome's dialog closes: a page that opens an app often moves on within
  // its site, and still means it.
  if (link_asked_on_.has_value() &&
      !net::registry_controlled_domains::SameDomainOrHost(
          *link_asked_on_, page.GetMainDocument().GetLastCommittedOrigin(),
          net::registry_controlled_domains::INCLUDE_PRIVATE_REGISTRIES)) {
    link_asked_on_.reset();
    AskOnceShown(base::BindOnce(
        [](WebViewGuest* guest) {
          guest->own_screen_link_.RunAndReset();
          if (guest->turns_.Withdraw(WebViewQuestion::kExternalApp,
                                     guest->asker_)) {
            guest->client_->ExternalAppWithdrawn();
          }
        },
        base::Unretained(this)));
  }
  favicon_reads_.InvalidateWeakPtrs();
  // A page left for the back/forward cache is frozen, not gone, so its asks
  // would wait until it is evicted. Each hears null, and asks the new page.
  for (auto& [id, waiter] : std::exchange(match_waiters_, {})) {
    std::move(waiter.callback).Run(std::nullopt);
  }
  // A login picked for the page before is not for this one, nor for that page
  // once it is back from the back/forward cache.
  login_frame_.reset();
  // A login form's page was replaced: its ask, if one waits, is over.
  login_page_frame_.reset();
  linked_favicons_.clear();
  ReportFavicon(GURL());
  ReportDescription(std::string());
  ReportSitePermissions();
  given_captures_.Clear();
}

namespace {

// How long a page has to leave fullscreen once the engine takes it out. The
// renderer leaves as soon as its visual properties drop the grant, which is
// within a frame or two; a page that has not after this stays in.
constexpr base::TimeDelta kLeavesFullscreenWithin = base::Seconds(2);

// A page's description: its first `<meta name="description">`, with the name
// matched without case, no longer than kMostTextBytes characters.
constexpr char16_t kReadDescription[] =
    u"document.querySelector('meta[name=\"description\" i]')"
    u"?.content.trim().slice(0, 4096) ?? ''";

}  // namespace

void WebViewGuest::ReadDescription() {
  CHECK(guest_contents_);
  content::RenderFrameHost& frame = *guest_contents_->GetPrimaryMainFrame();
  frame.ExecuteJavaScriptInIsolatedWorld(
      kReadDescription,
      base::BindOnce(&WebViewGuest::DescriptionRead,
                     weak_factory_.GetWeakPtr(), frame.GetWeakDocumentPtr()),
      kChromeInternalWorld);
}

void WebViewGuest::DescriptionRead(content::WeakDocumentPtr document,
                                   base::Value description) {
  if (document.AsRenderFrameHostIfValid() ==
      guest_contents_->GetPrimaryMainFrame()) {
    ReportDescription(description.is_string()
                          ? CutToSend(description.GetString())
                          : std::string());
  }
}

void WebViewGuest::ReportDescription(const std::string& description) {
  if (description != reported_description_) {
    reported_description_ = description;
    client_->DescriptionChanged(description);
  }
}

void WebViewGuest::CountMatches(const std::string& selector,
                                CountMatchesCallback callback) {
  if (!may_.Run(ReadingThePage())) {
    std::move(callback).Run(std::nullopt);
    return;
  }
  content::RenderFrameHost& frame = *guest_contents_->GetPrimaryMainFrame();
  frame.ExecuteJavaScriptInIsolatedWorld(
      CountMatchesScript(selector),
      // A frame that goes before the read runs drops the callback unrun. One
      // that went to another page first may have counted in that one, which the
      // shell may not be allowed to read.
      base::BindOnce(
          [](const content::WeakDocumentPtr& page,
             CountMatchesCallback callback, base::Value result) {
            std::move(callback).Run(page.AsRenderFrameHostIfValid() == nullptr
                                        ? std::nullopt
                                        : CountFrom(result));
          },
          frame.GetWeakDocumentPtr(),
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback),
                                                      std::nullopt)),
      kChromeInternalWorld);
}

void WebViewGuest::NextMatchCount(const std::string& selector,
                                  int32_t count,
                                  NextMatchCountCallback callback) {
  if (!may_.Run(ReadingThePage())) {
    std::move(callback).Run(std::nullopt);
    return;
  }
  content::RenderFrameHost* frame = guest_contents_->GetPrimaryMainFrame();
  if (!frame->IsRenderFrameLive()) {
    std::move(callback).Run(std::nullopt);
    return;
  }
  // A fresh pipe for each ask, held here until it answers, the frame goes,
  // or the page stops being the primary one (PrimaryPageChanged).
  const int id = next_match_waiter_++;
  MatchWaiter& waiter = match_waiters_[id];
  waiter.callback = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
      std::move(callback), std::nullopt);
  frame->GetRemoteAssociatedInterfaces()->GetInterface(&waiter.page);
  waiter.page.set_disconnect_handler(
      base::BindOnce(&WebViewGuest::MatchCountAnswered,
                     weak_factory_.GetWeakPtr(), id, std::nullopt));
  waiter.page->NextCount(selector, count,
                         base::BindOnce(&WebViewGuest::MatchCountAnswered,
                                        weak_factory_.GetWeakPtr(), id));
}

void WebViewGuest::MatchCountAnswered(int id, std::optional<int32_t> next) {
  auto waiter = match_waiters_.find(id);
  if (waiter == match_waiters_.end()) {
    return;
  }
  NextMatchCountCallback callback = std::move(waiter->second.callback);
  match_waiters_.erase(waiter);
  // The page can go, and the user take the permission back, while an ask waits.
  std::move(callback).Run(
      guest_contents_ && may_.Run(ReadingThePage()) ? next : std::nullopt);
}

namespace {

// Clicks in `document`, if ClickableScript answered that there is something to
// click. The page is told the user acted, as a press tells it: without that,
// Back skips the page a clicked link leaves, and a link to a new window is
// blocked as a popup.
void ClickIfThere(content::WeakDocumentPtr document,
                  const std::string& selector,
                  WebViewGuest::ClickMatchCallback callback,
                  base::Value there) {
  content::RenderFrameHost* frame = document.AsRenderFrameHostIfValid();
  const std::optional<bool> found = ClickedFrom(there);
  if (frame == nullptr || !found.value_or(false)) {
    std::move(callback).Run(frame == nullptr ? std::nullopt : found);
    return;
  }
  // On the same pipe as the script, so the page hears it first.
  frame->NotifyUserActivation(
      blink::mojom::UserActivationNotificationType::kInteraction);
  frame->ExecuteJavaScriptInIsolatedWorld(
      ClickMatchScript(selector, frame->GetLastCommittedOrigin()),
      base::BindOnce(
          [](WebViewGuest::ClickMatchCallback callback, base::Value result) {
            std::move(callback).Run(ClickedFrom(result));
          },
          std::move(callback)),
      kChromeInternalWorld);
}

}  // namespace

void WebViewGuest::ClickMatch(const std::string& selector,
                              ClickMatchCallback callback) {
  if (!may_.Run(ReadingThePage())) {
    std::move(callback).Run(std::nullopt);
    return;
  }
  CHECK(guest_contents_);
  content::RenderFrameHost* frame = guest_contents_->GetPrimaryMainFrame();
  // Asked first, so a page with nothing to click is not told the user acted.
  // A frame that goes before either script runs drops the callback unrun.
  frame->ExecuteJavaScriptInIsolatedWorld(
      ClickableScript(selector, frame->GetLastCommittedOrigin()),
      base::BindOnce(&ClickIfThere, frame->GetWeakDocumentPtr(), selector,
                     mojo::WrapCallbackWithDefaultInvokeIfNotRun(
                         std::move(callback), std::nullopt)),
      kChromeInternalWorld);
}

void WebViewGuest::ElementAt(const gfx::PointF& at,
                             ElementAtCallback callback) {
  if (!may_.Run(ReadingThePage())) {
    std::move(callback).Run(false, nullptr);
    return;
  }
  ReadElementAt(*guest_contents_->GetPrimaryMainFrame(), at,
                std::move(callback));
}

void WebViewGuest::ElementFor(int32_t ref, ElementForCallback callback) {
  if (!may_.Run(ReadingThePage())) {
    std::move(callback).Run(false, nullptr);
    return;
  }
  ReadElementFor(*guest_contents_->GetPrimaryMainFrame(), ref,
                 std::move(callback));
}

void WebViewGuest::StartPicking() {
  if (may_.Run(ReadingThePage())) {
    ElementPicker().Start();
  }
}

void WebViewGuest::StopPicking() {
  ElementPicker().Stop();
}

void WebViewGuest::Outline(const std::vector<int32_t>& refs,
                           const std::string& selector) {
  if (may_.Run(ReadingThePage())) {
    ElementPicker().Outline(refs, selector);
  }
}

void WebViewGuest::OpenPlace(const base::UnguessableToken& id) {
  CHECK(guest_contents_);
  if (!page_places_) {
    // Unretained: the guest owns the places.
    page_places_ = std::make_unique<PagePlaces>(
        base::BindRepeating(&WebViewGuest::BindPagePlaces,
                            base::Unretained(this)),
        GetPageSinks());
  }
  if (!page_places_->Open(id)) {
    receiver_.ReportBadMessage("domicile: opened one place twice");
  }
}

void WebViewGuest::ScrollPlace(const base::UnguessableToken& id,
                               const gfx::Vector2dF& by) {
  if (!page_places_ || !page_places_->ScrollBy(id, by)) {
    receiver_.ReportBadMessage("domicile: scrolled a place that is not open");
  }
}

void WebViewGuest::SwapPlace(const base::UnguessableToken& id) {
  if (!page_places_ || !page_places_->Swap(id)) {
    receiver_.ReportBadMessage("domicile: swapped a place that is not open");
  }
}

void WebViewGuest::ClosePlace(const base::UnguessableToken& id) {
  if (!page_places_ || !page_places_->Close(id)) {
    receiver_.ReportBadMessage("domicile: closed a place that is not open");
  }
}

std::vector<std::string> WebViewGuest::PlaceAppIds() const {
  return page_places_ ? page_places_->AppIds() : std::vector<std::string>();
}

void WebViewGuest::BindPagePlaces(
    mojo::PendingAssociatedReceiver<mojom::PagePlaces> receiver) {
  guest_contents_->GetPrimaryMainFrame()
      ->GetRemoteAssociatedInterfaces()
      ->GetInterface(std::move(receiver));
}

PageElementPicker& WebViewGuest::ElementPicker() {
  CHECK(guest_contents_);
  if (!element_picker_) {
    element_picker_ =
        std::make_unique<PageElementPicker>(*guest_contents_, *this);
  }
  return *element_picker_;
}

void WebViewGuest::PickHoverChanged(mojom::PointedElementPtr element,
                                    base::OnceClosure heard) {
  // The user can take the permission back while the shell picks. A null element
  // clears what it heard.
  if (element && !may_.Run(ReadingThePage())) {
    StopFollowing();
    std::move(heard).Run();
    return;
  }
  client_->PickHoverChanged(std::move(element), std::move(heard));
}

void WebViewGuest::Picked(mojom::PointedElementPtr element) {
  if (may_.Run(ReadingThePage())) {
    client_->Picked(std::move(element));
  }
}

void WebViewGuest::OutlinesChanged(mojom::PageOutlinesPtr outlines,
                                   base::OnceClosure heard) {
  // As PickHoverChanged: no outlines clear what the shell heard.
  if ((outlines->total > 0 || !outlines->elements.empty()) &&
      !may_.Run(ReadingThePage())) {
    StopFollowing();
    std::move(heard).Run();
    return;
  }
  client_->OutlinesChanged(std::move(outlines), std::move(heard));
}

void WebViewGuest::StopFollowing() {
  element_picker_->Stop();
  element_picker_->Outline({}, std::string());
}

content::RenderFrameHost& WebViewGuest::LoginFrame() {
  CHECK(guest_contents_);
  return content::DomicileFocusedFrameOf(*guest_contents_);
}

// static
void WebViewGuest::BindLoginAgent(
    content::RenderFrameHost& frame,
    mojo::AssociatedRemote<mojom::PageLogin>& agent) {
  agent.reset();
  frame.GetRemoteAssociatedInterfaces()->GetInterface(&agent);
  agent.reset_on_disconnect();
}

void WebViewGuest::FindLogin(FindLoginCallback callback) {
  if (!may_.Run(wire::Permission::kFillLogins)) {
    std::move(callback).Run(nullptr);
    return;
  }
  content::RenderFrameHost& frame = LoginFrame();
  if (!frame.IsRenderFrameLive()) {
    login_frame_.reset();
    std::move(callback).Run(nullptr);
    return;
  }
  // Read before the page is asked, from the browser's own record. An error
  // page has the address that failed, whose site did not write it.
  const std::optional<GURL> url = LoginAddress(
      frame.IsErrorDocument() ? GURL() : frame.GetLastCommittedURL(),
      frame.GetLastCommittedOrigin(),
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin());
  if (!url.has_value()) {
    login_frame_.reset();
    std::move(callback).Run(nullptr);
    return;
  }
  // Not bound again for the same document: that drops the ask it is answering.
  if (!login_frame_.is_bound() ||
      login_document_.AsRenderFrameHostIfValid() != &frame) {
    login_document_ = frame.GetWeakDocumentPtr();
    BindLoginAgent(frame, login_frame_);
  }
  login_frame_->Find(base::BindOnce(
      [](FindLoginCallback callback, const GURL& url,
         mojom::PageLoginFormPtr form) {
        std::move(callback).Run(form ? mojom::WebViewLoginForm::New(
                                           url, form->username, form->password)
                                     : nullptr);
      },
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), nullptr),
      *url));
}

void WebViewGuest::FillLogin(const std::optional<std::string>& username,
                             const std::optional<std::string>& password,
                             FillLoginCallback callback) {
  if (!may_.Run(wire::Permission::kFillLogins)) {
    std::move(callback).Run(false);
    return;
  }
  // Not LoginFrame, which may show another site by now. The document is checked
  // too: a FindLogin sent as its frame goes elsewhere reaches the next one.
  if (!login_frame_.is_bound() || !login_document_.AsRenderFrameHostIfValid()) {
    std::move(callback).Run(false);
    return;
  }
  login_frame_->Fill(
      username, password,
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), false));
}

void WebViewGuest::AskForLogin(mojom::WebViewLoginRequestPtr request,
                               AskForLoginCallback callback) {
  if (!may_.Run(wire::Permission::kFillLogins)) {
    std::move(callback).Run(nullptr);
    return;
  }
  CHECK(guest_contents_);
  // The element refuses such a form, so only a broken renderer sends one.
  if (!request->url.SchemeIs(url::kHttpsScheme) ||
      (!request->username.has_value() && !request->password.has_value())) {
    receiver_.ReportBadMessage(kNoLoginForm);
    return;
  }
  if (!window_id_.empty() || extension_popup_) {
    std::move(callback).Run(nullptr);
    return;
  }
  // The older form's frame first: its going answers whichever ask waits.
  login_page_frame_.reset();
  AnswerLogin(nullptr);
  // Content drops a load that repeats one just started, and an ask for the same
  // address is one, with another form.
  guest_contents_->Stop();
  if (!login_page_.has_value()) {
    Host().LoginPageOpening(*guest_contents_);
  }
  LoginPage& page = login_page_.emplace();
  page.url = request->url;
  page.title = std::move(request->title);
  page.username = std::move(request->username);
  page.password = std::move(request->password);
  page.submit = std::move(request->submit);
  page.style = std::move(request->style);
  login_callback_ =
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), nullptr);
  content::NavigationController::LoadURLParams params(page.url);
  params.transition_type = ui::PAGE_TRANSITION_AUTO_TOPLEVEL;
  guest_contents_->GetController().LoadURLWithParams(params);
}

void WebViewGuest::AnswerLogin(mojom::PageLoginValuesPtr login) {
  if (login_callback_) {
    std::move(login_callback_).Run(std::move(login));
  }
}

bool WebViewGuest::DisallowsServiceWorkerControl() {
  return login_page_.has_value();
}

void WebViewGuest::OnContentSettingChanged(
    const ContentSettingsPattern& primary_pattern,
    const ContentSettingsPattern& secondary_pattern,
    ContentSettingsTypeSet content_type_set) {
  ReportSitePermissions();
  if (content_type_set.Contains(ContentSettingsType::SOUND)) {
    ApplySiteMuted();
  }
}

void WebViewGuest::SetSiteMuted(bool muted) {
  CHECK(guest_contents_);
  const GURL site =
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin().GetURL();
  // As in SetSitePermission.
  if (!HasSitePermissions(site)) {
    LOG(WARNING) << "domicile: the shell muted or unmuted the site of a page "
                    "with none; it is dropped.";
    return;
  }
  HostContentSettingsMap* map =
      permissions::PermissionsClient::Get()->GetSettingsMap(
          guest_contents_->GetBrowserContext());
  // As Chrome's SetSitesMuted does. The default is to be heard.
  map->SetContentSettingDefaultScope(
      site, site, ContentSettingsType::SOUND,
      muted ? CONTENT_SETTING_BLOCK : CONTENT_SETTING_DEFAULT);
  // An extension may have set this page's own apart from its site's, and the
  // user means what they hear.
  guest_contents_->SetAudioMuted(muted);
}

// Chrome's SoundContentSettingObserver does this for a tab, which a guest is
// not.
void WebViewGuest::ApplySiteMuted() {
  const GURL site =
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin().GetURL();
  const bool muted =
      HasSitePermissions(site) &&
      permissions::PermissionsClient::Get()
              ->GetSettingsMap(guest_contents_->GetBrowserContext())
              ->GetContentSetting(site, site, ContentSettingsType::SOUND) ==
          CONTENT_SETTING_BLOCK;
  // One already muted was by an extension, whose mute outlasts the site's.
  if (muted == muted_for_site_ || (muted && guest_contents_->IsAudioMuted())) {
    return;
  }
  muted_for_site_ = muted;
  guest_contents_->SetAudioMuted(muted);
}

void WebViewGuest::OnAudioStateChanged(bool audible) {
  if (audible) {
    went_quiet_.Stop();
  } else {
    // As Chrome's RecentlyAudibleHelper does, so a pause between two sounds
    // does not flash the shell's speaker.
    constexpr base::TimeDelta kQuietAfter = base::Seconds(2);
    // Unretained: this owns the timer.
    went_quiet_.Start(FROM_HERE, kQuietAfter,
                      base::BindOnce(&WebViewGuest::ReportSound,
                                     base::Unretained(this)));
  }
  ReportSound();
}

void WebViewGuest::DidUpdateAudioMutingState(bool muted) {
  ReportSound();
}

void WebViewGuest::ReportSound() {
  const bool playing =
      guest_contents_->IsCurrentlyAudible() || went_quiet_.IsRunning();
  const bool muted = guest_contents_->IsAudioMuted();
  if (playing == reported_playing_ && muted == reported_muted_) {
    return;
  }
  reported_playing_ = playing;
  reported_muted_ = muted;
  client_->SoundChanged(playing, muted);
}

void WebViewGuest::ReportSitePermissions() {
  CHECK(guest_contents_);
  const GURL site =
      guest_contents_->GetPrimaryMainFrame()->GetLastCommittedOrigin().GetURL();
  std::vector<
      std::pair<mojom::WebViewPermission, mojom::WebViewPermissionSetting>>
      now;
  if (HasSitePermissions(site)) {
    const HostContentSettingsMap* map =
        permissions::PermissionsClient::Get()->GetSettingsMap(
            guest_contents_->GetBrowserContext());
    for (const mojom::WebViewPermission permission : kSitePermissions) {
      now.emplace_back(permission,
                       SettingFor(map->GetContentSetting(
                           site, site, SettingsTypeFor(permission))));
    }
  }
  if (now == reported_site_permissions_) {
    return;
  }
  reported_site_permissions_ = now;
  std::vector<mojom::WebViewSitePermissionPtr> report;
  for (const auto& [permission, setting] : now) {
    report.push_back(mojom::WebViewSitePermission::New(permission, setting));
  }
  client_->SitePermissionsChanged(std::move(report));
}

void WebViewGuest::ReportSitePrivacy() {
  CHECK(guest_contents_);
  const PagePrivacy& privacy = *PagePrivacy::FromWebContents(guest_contents_);
  std::string site = privacy.site();
  mojom::WebViewSitePrivacyPtr now;
  if (!site.empty()) {
    std::vector<mojom::WebViewPageProtectionPtr> protections;
    for (const PageProtection protection : kPageProtections) {
      protections.push_back(mojom::WebViewPageProtection::New(
          WireProtectionOf(protection), privacy.IsOn(protection),
          WireSetForOf(privacy.SetFor(protection))));
    }
    std::vector<mojom::WebViewBlockedPopupPtr> blocked_popups;
    for (const BlockedPopup& popup : privacy.blocked_popups()) {
      blocked_popups.push_back(mojom::WebViewBlockedPopup::New(
          popup.id, popup.url, WireReasonOf(popup.reason)));
    }
    std::vector<mojom::WebViewHiddenElementPtr> hidden_elements;
    for (const HiddenElement& element : privacy.hidden()) {
      hidden_elements.push_back(
          mojom::WebViewHiddenElement::New(element.selector, element.name));
    }
    now = mojom::WebViewSitePrivacy::New(
        std::move(site), WireModeOf(privacy.mode()),
        WireSetForOf(privacy.set_for()), privacy.blocked(),
        std::move(protections), std::move(blocked_popups),
        std::move(hidden_elements));
  }
  if (now.Equals(reported_site_privacy_)) {
    return;
  }
  reported_site_privacy_ = now.Clone();
  client_->SitePrivacyChanged(std::move(now));
}

void WebViewGuest::ReportRenderProcess() {
  CHECK(guest_contents_);
  // WebContents sets the status, then calls NavigationStateChanged, both when
  // the renderer goes away and when a new one is up.
  const mojom::WebViewRenderProcess state =
      RenderProcessOf(guest_contents_->GetCrashedStatus());
  const int exit_code = state == mojom::WebViewRenderProcess::kRunning
                            ? 0
                            : guest_contents_->GetCrashedErrorCode();
  if (state == reported_render_process_ && exit_code == reported_exit_code_) {
    return;
  }
  reported_render_process_ = state;
  reported_exit_code_ = exit_code;
  client_->RenderProcessChanged(state, exit_code);
}

namespace {

// Whether `request` names a source the user picked for an extension
// (chrome.desktopCapture), which is good for one request. The stream is the
// main frame's, as in Chrome's DesktopCaptureAccessHandler.
bool PickedByExtension(content::WebContents& page,
                       const content::MediaStreamRequest& request) {
  if (request.requested_video_device_ids.empty()) {
    return false;
  }
  content::RenderFrameHost& frame = *page.GetPrimaryMainFrame();
  return content::DesktopStreamsRegistry::GetInstance()
             ->RequestMediaForStreamId(
                 request.requested_video_device_ids[0],
                 frame.GetProcess()->GetDeprecatedID(), frame.GetRoutingID(),
                 request.url_origin, content::kRegistryStreamTypeDesktop)
             .type != content::DesktopMediaID::TYPE_NONE;
}

// Every guest's screen share pickers.
PickerTurns& ScreenPickers() {
  static base::NoDestructor<PickerTurns> turns;
  return *turns;
}

}  // namespace

namespace {

// Whether the page that asked for `request`'s capture is still there.
bool StillAsks(const content::MediaStreamRequest& request) {
  const content::RenderFrameHost* frame = content::RenderFrameHost::FromID(
      request.render_process_id, request.render_frame_id);
  return frame && frame->IsActive() &&
         frame->GetLastCommittedOrigin() == request.url_origin;
}

}  // namespace

void WebViewGuest::EndLeftScreenAsks() {
  std::erase_if(screen_asks_, [](const auto& entry) {
    content::RenderFrameHost* const frame =
        entry.second.document.AsRenderFrameHostIfValid();
    // A page left for the back/forward cache is not active.
    return frame == nullptr || !frame->IsActive();
  });
}

void WebViewGuest::RequestMediaAccessPermission(
    content::WebContents* web_contents,
    const content::MediaStreamRequest& request,
    content::MediaResponseCallback callback) {
  if (IsScreenCapture(request.video_type)) {
    Media().MayCaptureScreen(
        *web_contents, request,
        base::BindOnce(
            [](base::WeakPtr<WebViewGuest> guest,
               base::WeakPtr<content::WebContents> web_contents,
               const content::MediaStreamRequest& request,
               content::MediaResponseCallback callback,
               base::expected<ScreenGrant,
                              blink::mojom::MediaStreamRequestResult> grant) {
              // The app may take its time: a page that left meanwhile has no
              // capture to be asked about.
              if (grant.has_value() && guest && web_contents &&
                  StillAsks(request)) {
                guest->CaptureScreen(*web_contents, request, *grant,
                                     std::move(callback));
                return;
              }
              std::move(callback).Run(
                  blink::mojom::StreamDevicesSet(),
                  grant.error_or(blink::mojom::MediaStreamRequestResult::
                                     PERMISSION_DENIED),
                  /*ui=*/nullptr);
            },
            GetWeakPtr(), web_contents->GetWeakPtr(), request,
            std::move(callback)));
    return;
  }
  if (!IsDeviceCapture(request.audio_type, request.video_type)) {
    LOG(WARNING) << "domicile: a <webview>'s page asked to capture something "
                    "other than a camera, microphone or screen; it is refused.";
    content::WebContentsDelegate::RequestMediaAccessPermission(
        web_contents, request, std::move(callback));
    return;
  }
  // The guest keeps what the shell gave this page until the page changes;
  // see GivenCaptures.
  Media().Request(
      *web_contents, request,
      base::BindOnce(
          [](base::WeakPtr<WebViewGuest> guest, uint64_t page,
             const url::Origin& origin, content::MediaResponseCallback callback,
             const blink::mojom::StreamDevicesSet& devices,
             blink::mojom::MediaStreamRequestResult result,
             std::unique_ptr<content::MediaStreamUI> ui) {
            if (guest) {
              guest->given_captures_.Answered(page, origin, devices, result);
            }
            std::move(callback).Run(devices, result, std::move(ui));
          },
          GetWeakPtr(), given_captures_.page(), request.url_origin,
          std::move(callback)));
}

void WebViewGuest::CaptureScreen(content::WebContents& web_contents,
                                 const content::MediaStreamRequest& request,
                                 const ScreenGrant& grant,
                                 content::MediaResponseCallback callback) {
  const bool hears = WantsScreenSound(request.audio_type) && grant.audio;
  // Whether it hears what it sees, or another window.
  const bool audio = hears && !grant.sound_window;
  const bool mute = grant.mute.value_or(request.suppress_local_audio_playback);
  const auto with_sound =
      base::BindRepeating(&WithWindowSound, web_contents.GetWeakPtr(),
                          hears ? grant.sound_window : std::nullopt, mute);
  if (const std::optional<std::string> named =
          grant.window ? grant.window : NamedWindowSource(request)) {
    // The page's app named one of its own windows: it is captured as a tab,
    // as a browser window picked in the desktop's picker is.
    blink::mojom::StreamDevicesSetPtr tab = with_sound.Run(BrowserWindowTab(
        web_contents.GetWeakPtr(), request.url_origin, audio, mute, *named));
    if (tab) {
      std::unique_ptr<content::MediaStreamUI> share = ShareOf(*tab);
      std::move(callback).Run(
          *AsRequested(request.video_type, request.audio_type, std::move(tab)),
          blink::mojom::MediaStreamRequestResult::OK, std::move(share));
    } else {
      std::move(callback).Run(
          blink::mojom::StreamDevicesSet(),
          blink::mojom::MediaStreamRequestResult::INVALID_STATE,
          /*ui=*/nullptr);
    }
    return;
  }
  if (!MayAskForScreen(
          request.video_type,
          /*is_electron_app=*/!window_source_finding_.is_null(),
          [&] { return PickedByExtension(web_contents, request); })) {
    LOG(WARNING) << "domicile: a <webview>'s page asked to capture the "
                    "screen as only an Electron app may; it is refused.";
    std::move(callback).Run(
        blink::mojom::StreamDevicesSet(),
        blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED,
        /*ui=*/nullptr);
    return;
  }
  content::RenderFrameHost* const frame = content::RenderFrameHost::FromID(
      request.render_process_id, request.render_frame_id);
  CHECK(frame);
  const int id = next_screen_ask_++;
  ScreenAsk& ask = screen_asks_[id];
  ask.document = frame->GetWeakDocumentPtr();
  // Unretained, here and below: the guest owns the ask, whose turn and
  // choice run these only while alive.
  ScreenChoice::Answer answer = base::BindOnce(
      [](WebViewGuest* guest, int id, blink::mojom::MediaStreamType video,
         blink::mojom::MediaStreamType audio,
         base::RepeatingCallback<blink::mojom::StreamDevicesSetPtr(
             blink::mojom::StreamDevicesSetPtr)> with_sound,
         content::MediaResponseCallback callback,
         blink::mojom::StreamDevicesSetPtr devices,
         blink::mojom::MediaStreamRequestResult result) {
        guest->screen_asks_.erase(id);
        devices = with_sound.Run(std::move(devices));
        std::unique_ptr<content::MediaStreamUI> share = ShareOf(*devices);
        std::move(callback).Run(*AsRequested(video, audio, std::move(devices)),
                                result, std::move(share));
      },
      base::Unretained(this), id, request.video_type, request.audio_type,
      with_sound, std::move(callback));
  ask.turn = ScreenPickers().Wait(base::BindOnce(
      [](WebViewGuest* guest, int id, ScreenSound sound,
         ScreenChoice::CaptureBrowserWindow capture_browser_window,
         ScreenChoice::Answer answer) {
        guest->screen_asks_.at(id).choice = std::make_unique<ScreenChoice>(
            MakePortalPicker(), sound,
            base::BindOnce(&AskWhatThePortalPicked),
            std::move(capture_browser_window), std::move(answer));
      },
      base::Unretained(this), id,
      audio ? ScreenSoundOf(request.audio_type, request.exclude_system_audio)
            : ScreenSound::kNone,
      base::BindOnce(&PickedBrowserWindowTab, web_contents.GetWeakPtr(),
                     request.url_origin, audio, mute),
      std::move(answer)));
}

std::optional<std::string> WebViewGuest::NamedWindowSource(
    const content::MediaStreamRequest& request) const {
  if (window_source_finding_.is_null() ||
      request.video_type !=
          blink::mojom::MediaStreamType::GUM_DESKTOP_VIDEO_CAPTURE ||
      request.requested_video_device_ids.empty()) {
    return std::nullopt;
  }
  const content::DesktopMediaID source =
      content::DesktopMediaID::Parse(request.requested_video_device_ids[0]);
  if (source.type != content::DesktopMediaID::TYPE_WINDOW ||
      source.id < 1 || source.id > std::numeric_limits<int>::max()) {
    return std::nullopt;
  }
  return window_source_finding_.Run(static_cast<int>(source.id));
}

bool WebViewGuest::CheckMediaAccessPermission(
    content::RenderFrameHost* render_frame_host,
    const url::Origin& security_origin,
    blink::mojom::MediaStreamType type) {
  return given_captures_.Gave(security_origin, type) ||
         Media().Check(*render_frame_host, security_origin, type);
}

void WebViewGuest::ReportZoom() {
  const double zoom = GetZoomFactor();

  // ZoomValuesEqual, not `!=`: the factor round-trips through a logarithm.
  if (!blink::ZoomValuesEqual(zoom, reported_zoom_)) {
    const double was = reported_zoom_;
    reported_zoom_ = zoom;
    client_->ZoomChanged(zoom);
    zoom_callbacks_.Notify(was, zoom);
  }
}

void WebViewGuest::LoadProgressChanged(double progress) {
  ReportLoadProgress(progress);
}

void WebViewGuest::OnDownloadCreated(content::DownloadManager* manager,
                                     download::DownloadItem* item) {
  if (content::DownloadItemUtils::GetWebContents(item) != guest_contents_) {
    return;
  }
  // Saving a page before it finished loading leaves its window open, as in
  // Chrome.
  base::OnceClosure settled =
      item->IsSavePackageDownload()
          ? base::DoNothing()
          : base::BindOnce(&WebViewGuest::CloseIfNothingLoaded,
                           weak_factory_.GetWeakPtr());
  DeskDownloads::Get().Add(
      item, window_id_,
      guest_contents_->GetBrowserContext()->IsOffTheRecord(),
      window_id_.empty() || is_app_page()
          ? base::BindRepeating(
                [](base::WeakPtr<WebViewGuest> guest,
                   const download::DownloadItem& item,
                   base::OnceCallback<void(bool)> answered) {
                  // `answered` runs with no where the page is gone.
                  return guest ? guest->AskToKeep(item, std::move(answered))
                               : base::ScopedClosureRunner();
                },
                weak_factory_.GetWeakPtr())
          : base::BindRepeating(&WebViewGuest::AskWindowToKeep, window_id_),
      std::move(settled));
}

// static
base::ScopedClosureRunner WebViewGuest::AskWindowToKeep(
    const std::string& window,
    const download::DownloadItem& item,
    base::OnceCallback<void(bool)> answered) {
  WebViewGuest* guest = Host().Find(
      *content::DownloadItemUtils::GetBrowserContext(&item), window);
  // `answered` runs with no where the window closed.
  return guest == nullptr ? base::ScopedClosureRunner()
                          : guest->AskToKeep(item, std::move(answered));
}

base::ScopedClosureRunner WebViewGuest::AskToKeep(
    const download::DownloadItem& item,
    base::OnceCallback<void(bool)> answered) {
  if (is_app_page()) {
    // Electron saves an app's download however it came.
    std::move(answered).Run(true);
    return base::ScopedClosureRunner();
  }
  const base::FilePath& path = item.GetTargetFilePath();
  const int id = AskPrompt(
      mojom::WebViewPrompt::New(
          mojom::WebViewPromptKind::kFileInsecure,
          url::Origin::Create(item.GetTabUrl()).GetURL(),
          path.BaseName().AsUTF8Unsafe(),
          std::vector<std::string>{path.AsUTF8Unsafe()}, std::string()),
      base::BindOnce(
          [](base::OnceCallback<void(bool)> answered, bool accepted, int,
             std::string) { std::move(answered).Run(accepted); },
          std::move(answered)));
  return base::ScopedClosureRunner(
      base::BindOnce(&WebViewGuest::WithdrawPrompt, weak_factory_.GetWeakPtr(),
                     id));
}

void WebViewGuest::ManagerGoingDown(content::DownloadManager* manager) {
  download_manager_observation_.Reset();
}

void WebViewGuest::DidStartDrag(content::RenderFrameHost* source,
                                const content::DropData& data) {
  // As for an app's channel (PopulateChromeFrameBinders): the document is on
  // the app's origin, in the window opened for it.
  const url::Origin& origin = source->GetLastCommittedOrigin();
  if (!app_host_.empty() && origin.scheme() == kDomicileScheme &&
      origin.host() == app_host_ && data.drag_id) {
    CarryDraggedFiles(*data.drag_id, origin, data.custom_data);
  }
}

void WebViewGuest::DidReceiveFindReply(int request_id,
                                       int number_of_matches,
                                       const gfx::Rect& selection_rect,
                                       int active_match_ordinal,
                                       bool final_update) {
  // Drop replies to a stopped or replaced search.
  if (find_text_.empty() || request_id < find_session_id_) {
    return;
  }
  // Enough counts spell the text out, so they are for a shell that may read
  // all of it. The page still shows its matches. None, rather than the count
  // of an earlier text or of the page before a frame came.
  if (!MayReadEveryFrame()) {
    ReportFind(0, 0);
    return;
  }
  // -1 means "no change" in either field.
  ReportFind(
      number_of_matches == -1 ? reported_find_matches_ : number_of_matches,
      active_match_ordinal == -1 ? reported_find_active_match_
                                 : active_match_ordinal);
}

void WebViewGuest::ReportFind(int matches, int active_match) {
  if (matches != reported_find_matches_ ||
      active_match != reported_find_active_match_) {
    reported_find_matches_ = matches;
    reported_find_active_match_ = active_match;
    client_->FindChanged(matches, active_match);
  }
}

void WebViewGuest::EndFind() {
  find_text_.clear();
  ReportFind(0, 0);
}

namespace {

mojom::WebViewDialogType ToDialogType(content::JavaScriptDialogType type) {
  switch (type) {
    case content::JAVASCRIPT_DIALOG_TYPE_ALERT:
      return mojom::WebViewDialogType::kAlert;
    case content::JAVASCRIPT_DIALOG_TYPE_CONFIRM:
      return mojom::WebViewDialogType::kConfirm;
    case content::JAVASCRIPT_DIALOG_TYPE_PROMPT:
      return mojom::WebViewDialogType::kPrompt;
  }
  NOTREACHED();
}

// The element's reply, in the strings content takes.
void DialogAnswered(GuestDialogs::Closed answer,
                    bool accepted,
                    const std::string& user_input) {
  std::move(answer).Run(accepted, base::UTF8ToUTF16(user_input));
}

}  // namespace

content::JavaScriptDialogManager* WebViewGuest::GetJavaScriptDialogManager(
    content::WebContents* source) {
  return this;
}

void WebViewGuest::AskDialog(const GURL& origin,
                             mojom::WebViewDialogType type,
                             const std::string& message,
                             const std::string& default_prompt,
                             GuestDialogs::Closed answer) {
  // Wrapped, as in AskPermission: the page is paused until it gets an answer,
  // and a pipe closing unanswered must still give one. Then it leaves, as an
  // unclaimed event does; any other dialog is canceled.
  const bool leaves = type == mojom::WebViewDialogType::kBeforeunload;
  AskOnceShown(base::BindOnce(
      &WebViewGuest::AskInTurn, base::Unretained(this),
      WebViewQuestion::kDialog, asker_,
      base::BindOnce(
          [](const GURL& origin, mojom::WebViewDialogType type,
             const std::string& message, const std::string& default_prompt,
             base::OnceCallback<void(bool, const std::string&)> once,
             mojom::WebViewGuestClient& element, base::OnceClosure answered) {
            element.DialogRequested(origin, type, message, default_prompt,
                                    std::move(once).Then(std::move(answered)));
          },
          origin, type, message, default_prompt,
          mojo::WrapCallbackWithDefaultInvokeIfNotRun(
              base::BindOnce(&DialogAnswered, std::move(answer)), leaves,
              std::string()))));
}

void WebViewGuest::WithdrawDialog() {
  AskOnceShown(base::BindOnce(
      [](WebViewGuest* guest) {
        if (guest->turns_.Withdraw(WebViewQuestion::kDialog, guest->asker_)) {
          guest->client_->DialogWithdrawn();
        }
      },
      base::Unretained(this)));
}

void WebViewGuest::RunJavaScriptDialog(
    content::WebContents* web_contents,
    content::RenderFrameHost* render_frame_host,
    content::JavaScriptDialogType dialog_type,
    const std::u16string& message_text,
    const std::u16string& default_prompt_text,
    DialogClosedCallback callback,
    bool* did_suppress_message) {
  const GURL origin = render_frame_host->GetLastCommittedOrigin().GetURL();
  const mojom::WebViewDialogType type = ToDialogType(dialog_type);
  const bool opened = dialogs_.Open(
      GuestDialogs::Shown{.type = type,
                          .message = message_text,
                          .default_prompt = default_prompt_text},
      std::move(callback),
      base::BindOnce(&WebViewGuest::AskDialog, base::Unretained(this), origin,
                     type, base::UTF16ToUTF8(message_text),
                     base::UTF16ToUTF8(default_prompt_text)));
  // The dialog guard greps for these.
  if (opened) {
    LOG(INFO) << "domicile: a <webview>'s page opened a dialog; asking the "
                 "shell.";
    dialog_opened_.Notify();
  } else {
    LOG(WARNING) << "domicile: a <webview>'s page opened a dialog while one "
                    "was open; dismissed.";
  }
  *did_suppress_message = !opened;
}

void WebViewGuest::RunBeforeUnloadDialog(
    content::WebContents* web_contents,
    content::RenderFrameHost* render_frame_host,
    bool is_reload,
    DialogClosedCallback callback) {
  const GURL origin = render_frame_host->GetLastCommittedOrigin().GetURL();
  // Split so a refused one can still leave: GuestDialogs drops what it
  // refuses, and content waits for an answer.
  auto [asked, refused] = base::SplitOnceCallback(std::move(callback));
  if (!unload_deciding_.is_null()) {
    const bool opened = dialogs_.OpenUnload(
        /*shown=*/std::nullopt, std::move(asked),
        base::BindOnce(
            [](const UnloadDeciding& deciding, GuestDialogs::Closed answer) {
              deciding.Run(base::BindOnce(
                  [](GuestDialogs::Closed answer, bool unload) {
                    std::move(answer).Run(unload, std::u16string());
                  },
                  std::move(answer)));
            },
            unload_deciding_));
    if (opened) {
      LOG(INFO) << "domicile: an Electron page asked to stay; asking its app.";
    } else {
      LOG(WARNING) << "domicile: an Electron page asked to stay while a "
                      "dialog was open; it leaves.";
      std::move(refused).Run(true, std::u16string());
    }
    return;
  }
  const bool opened = dialogs_.OpenUnload(
      GuestDialogs::Shown{.type = mojom::WebViewDialogType::kBeforeunload},
      std::move(asked),
      // Chrome shows no text from the page.
      base::BindOnce(&WebViewGuest::AskDialog, base::Unretained(this), origin,
                     mojom::WebViewDialogType::kBeforeunload, std::string(),
                     std::string()));
  // The beforeunload guard greps for these.
  if (opened) {
    LOG(INFO) << "domicile: a <webview>'s page asked to stay; asking the "
                 "shell.";
    dialog_opened_.Notify();
  } else {
    LOG(WARNING) << "domicile: a <webview>'s page asked to stay while a "
                    "dialog was open; it leaves.";
    std::move(refused).Run(true, std::u16string());
  }
}

void WebViewGuest::CancelDialogs(content::WebContents* web_contents,
                                 bool reset_state) {
  const bool shell_shows_it = dialogs_.shown().has_value();
  if (dialogs_.Answer(false, std::u16string()) && shell_shows_it) {
    WithdrawDialog();
  }
}

bool WebViewGuest::IsWebContentsCreationOverridden(
    content::RenderFrameHost* opener,
    content::SiteInstance* source_site_instance,
    content::mojom::WindowContainerType window_container_type,
    const GURL& opener_url,
    const std::string& frame_name,
    const GURL& target_url) {
  return false;
}

content::WebContents* WebViewGuest::CreateCustomWebContents(
    content::RenderFrameHost* opener,
    content::SiteInstance* source_site_instance,
    bool is_new_browsing_instance,
    const GURL& opener_url,
    const std::string& frame_name,
    const GURL& target_url,
    ui::mojom::WindowOpenDisposition disposition,
    const blink::mojom::WindowFeatures& window_features,
    const content::StoragePartitionConfig& partition_config,
    content::SessionStorageNamespaceHandle* session_storage_namespace) {
  NOTREACHED();
}

std::unique_ptr<content::WebContents> WebViewGuest::CreateNewGuestWindow(
    const content::WebContents::CreateParams& create_params) {
  return Host().MakeOpenedWindow(create_params,
                                 /*electron=*/!window_opening_.is_null());
}

namespace {

WebViewGuest::WindowRequest RequestFor(
    const GURL& url,
    std::string frame_name,
    ui::mojom::WindowOpenDisposition disposition,
    const blink::mojom::WindowFeatures& features,
    const GURL& referrer) {
  return WebViewGuest::WindowRequest{
      .url = url,
      .frame_name = std::move(frame_name),
      .disposition = disposition,
      .x = features.has_x ? std::optional<int>(features.bounds.x())
                          : std::nullopt,
      .y = features.has_y ? std::optional<int>(features.bounds.y())
                          : std::nullopt,
      .width = features.has_width ? std::optional<int>(features.bounds.width())
                                  : std::nullopt,
      .height = features.has_height
                    ? std::optional<int>(features.bounds.height())
                    : std::nullopt,
      .popup = features.is_popup,
      .referrer = referrer,
  };
}

}  // namespace

bool WebViewGuest::TakeNoopenerWindow(
    const GURL& target_url,
    const std::string& frame_name,
    ui::mojom::WindowOpenDisposition disposition,
    const blink::mojom::WindowFeatures& features,
    const GURL& referrer) {
  // Before an app is asked, which could open the window itself.
  if (KeepsWindowsShut(target_url)) {
    return true;
  }
  if (window_opening_.is_null()) {
    return false;
  }
  // guard-electron-window-open.sh greps for this.
  LOG(INFO) << "domicile: a <webview>'s page asked for a noopener window at "
            << target_url.possibly_invalid_spec() << "; its embedder decides.";
  window_opening_.Run(
      RequestFor(target_url, frame_name, disposition, features, referrer),
      nullptr);
  return true;
}

bool WebViewGuest::KeepsWindowsShut(const GURL& target_url) const {
  if (!agent_site_.has_value()) {
    return false;
  }
  // The agent site guard greps for this.
  LOG(INFO) << "domicile: an agent is kept on " << agent_site_->Serialize()
            << "; its page opened no window at "
            << target_url.possibly_invalid_spec() << ".";
  return true;
}

content::WebContents* WebViewGuest::AddNewContents(
    content::WebContents* source,
    std::unique_ptr<content::WebContents> new_contents,
    const GURL& target_url,
    ui::mojom::WindowOpenDisposition disposition,
    const blink::mojom::WindowFeatures& window_features,
    bool user_gesture,
    bool* was_blocked) {
  if (KeepsWindowsShut(target_url)) {
    return nullptr;
  }
  // As a tab in Chrome: window.open() in a middle or Ctrl click asks for this.
  const bool behind =
      disposition == ui::mojom::WindowOpenDisposition::kNewBackgroundTab;
  // A page in an app's <webview> keeps no opener: its window would be in the
  // app's storage. It opens as an ordinary browser window, as a link a native
  // program opens does. See WebViewEmbedder::kApp.
  // Only on a click. Popup blocking watches it and the page that opened it,
  // as it does an adopted window.
  if (embedder_ == WebViewEmbedder::kApp) {
    if (!user_gesture || !target_url.is_valid()) {
      LOG(WARNING) << "domicile: a page in an app's <webview> opened a window "
                      "without a click or an address; refused.";
      return nullptr;
    }
    LOG(INFO) << "domicile: a page in an app's <webview> opened a window at "
              << target_url.possibly_invalid_spec()
              << "; it opens with no opener, in the profile's own storage.";
    const WebViewGuest* made = FromWebContents(new_contents.get());
    CHECK(made);
    if (WebViewGuest* window =
            OpenWindowAt(target_url, made->opened_by_, behind)) {
      WatchPopup(*guest_contents_, window->contents());
    }
    return nullptr;
  }
  if (!window_opening_.is_null()) {
    // guard-electron-window-open.sh greps for this.
    LOG(INFO) << "domicile: a <webview>'s page opened a window at "
              << target_url.possibly_invalid_spec()
              << "; its embedder decides whether it shows.";
    WindowRequest request = RequestFor(
        target_url, new_contents->GetPrimaryMainFrame()->GetFrameName(),
        disposition, window_features, guest_contents_->GetLastCommittedURL());
    window_opening_.Run(std::move(request), std::move(new_contents));
    return nullptr;
  }
  WebViewGuest* opened = FromWebContents(new_contents.get());
  CHECK(opened);
  // Its options, not `disposition`, say which window is one: the renderer sends
  // both, and content does not check that they agree.
  const std::optional<blink::mojom::PictureInPictureWindowOptions>
      picture_in_picture = new_contents->GetPictureInPictureOptions();
  opened->opened_as_popup_ =
      picture_in_picture.has_value() ||
      disposition == ui::mojom::WindowOpenDisposition::kNewPopup;
  if (picture_in_picture.has_value()) {
    // As Chrome's PictureInPictureWindowManager. The controller closes the
    // window with this page, and as the window navigates; a page has one, so
    // the last is closed first.
    content::DocumentPictureInPictureWindowController& controller =
        *content::PictureInPictureWindowController::
            GetOrCreateDocumentPictureInPictureController(
                guest_contents_.get());
    controller.Close(/*should_pause_video=*/false);
    controller.SetChildWebContents(new_contents.get());
    controller.Show();
  }
  // A website's popup, and the page that opened it, are watched for what
  // popup blocking stops.
  WatchPopup(*guest_contents_, *new_contents);
  // Only the size the page asked for is kept, so the shell can float a sized
  // window, such as a call's, at that size. The shell places windows itself.
  // Content navigates the window after this returns. The shell hears which
  // window opened it, to open it from there.
  const gfx::Size size =
      picture_in_picture.has_value()
          ? PictureInPictureSize(*picture_in_picture)
          : gfx::Size(
                window_features.has_width ? window_features.bounds.width() : 0,
                window_features.has_height ? window_features.bounds.height()
                                           : 0);
  Host().AdoptOpenedWindow(std::move(new_contents), target_url, size,
                           window_id_, behind);
  return nullptr;
}

void WebViewGuest::DidOpenRequestedURL(
    content::WebContents* new_contents,
    content::RenderFrameHost* source_render_frame_host,
    const GURL& url,
    const content::Referrer& referrer,
    ui::mojom::WindowOpenDisposition disposition,
    ui::PageTransition transition,
    bool started_from_context_menu,
    bool renderer_initiated) {
  if (embedder_ != WebViewEmbedder::kApp) {
    return;
  }
  WebViewGuest* opened = FromWebContents(new_contents);
  CHECK(opened);
  opened->opened_by_ = {
      .referrer = referrer,
      .initiator_origin = source_render_frame_host->GetLastCommittedOrigin()};
}

content::WebContents* WebViewGuest::OpenURLFromTab(
    content::WebContents* source,
    const content::OpenURLParams& params,
    base::OnceCallback<void(content::NavigationHandle&)>
        navigation_handle_callback) {
  CHECK(guest_contents_);

  // `source` is always `guest_contents_`, the only WebContents this delegates
  // for.
  switch (params.disposition) {
    case ui::mojom::WindowOpenDisposition::kCurrentTab: {
      // LoadURLParams(params) keeps the referrer, transition, POST body and
      // initiator, so this continues the renderer's navigation.
      //
      // Logged before loading. `guard-webview-routed-link.sh` greps for this
      // to tell a routed navigation from one Blink handled in-process.
      LOG(INFO) << "domicile: a <webview> followed a link its page could not "
                   "follow itself, to "
                << params.url.possibly_invalid_spec();

      base::WeakPtr<content::NavigationHandle> navigation =
          guest_contents_->GetController().LoadURLWithParams(
              content::NavigationController::LoadURLParams(params));

      // The handle is null if the controller refused the navigation, which is
      // not an error.
      if (navigation_handle_callback && navigation) {
        std::move(navigation_handle_callback).Run(*navigation);
      }
      return guest_contents_;
    }

    case ui::mojom::WindowOpenDisposition::kNewForegroundTab:
    case ui::mojom::WindowOpenDisposition::kNewBackgroundTab:
    case ui::mojom::WindowOpenDisposition::kNewPopup:
    case ui::mojom::WindowOpenDisposition::kNewWindow: {
      if (KeepsWindowsShut(params.url)) {
        return nullptr;
      }
      // Same as CreateCustomWebContents; middle and Ctrl clicks arrive here
      // instead.
      //
      // Logged here, not in the shared ReportNewWindow, so
      // `guard-webview-routed-link.sh` can tell which path ran.
      LOG(INFO) << "domicile: a <webview> routed a second-window gesture its "
                   "page could not perform itself, to "
                << params.url.possibly_invalid_spec();

      if (!window_opening_.is_null()) {
        window_opening_.Run(
            RequestFor(params.url, std::string(), params.disposition,
                       blink::mojom::WindowFeatures(), params.referrer.url),
            nullptr);
        return nullptr;
      }
      // Returned so extensions hear which page opened it
      // (webNavigation.onCreatedNavigationTarget), unless its site is another
      // browser profile's, whose extensions know nothing of this page.
      // A middle or Ctrl click opens behind, and with Shift in front, as in
      // Chrome.
      const base::AutoReset<content::BrowserContext*> opening(
          &g_opening_from_link, guest_contents_->GetBrowserContext());
      WebViewGuest* opened = ReportNewWindow(
          params.url, {.referrer = params.referrer,
                       .initiator_origin = params.initiator_origin,
                       .extra_headers = params.extra_headers,
                       .post_data = params.post_data},
          params.disposition ==
              ui::mojom::WindowOpenDisposition::kNewBackgroundTab);
      return opened != nullptr && opened->contents().GetBrowserContext() ==
                                      guest_contents_->GetBrowserContext()
                 ? &opened->contents()
                 : nullptr;
    }

    default: {
      // Other dispositions (save to disk, singleton tab, off-the-record, ...)
      // need browser UI the desktop lacks. Refuse with a warning, not
      // silently.
      //
      // A `default` so new upstream values in this shared //ui/base enum do
      // not break the build.
      LOG(WARNING) << "domicile: a <webview> refused a navigation to "
                   << params.url.possibly_invalid_spec()
                   << " asked for with a disposition a browser window has no "
                      "answer for: "
                   << static_cast<int>(params.disposition);
      return nullptr;
    }
  }
}

WebViewGuest* WebViewGuest::ReportNewWindow(const GURL& target_url,
                                            const GuestLoadOptions& load,
                                            bool behind) {
  // Nothing could write into a blank window with no opener, so refuse it
  // instead of opening one.
  if (!target_url.is_valid()) {
    LOG(WARNING) << "domicile: a <webview>'s page asked for a window with no "
                    "address to open; refused, and no window is opened.";
    return nullptr;
  }

  LOG(INFO) << "domicile: opened a browser window at "
            << target_url.possibly_invalid_spec() << " with no opener.";

  return OpenWindowAt(target_url, load, behind);
}

void WebViewGuest::CloseContents(content::WebContents* source) {
  // UnloadForExit's page is done. A window closed here would not open again
  // in the next session.
  if (unloading_for_exit_) {
    unloaded_for_exit_.RunAndReset();
    return;
  }
  // The question where a download goes is drawn in the window, and closing it
  // cancels the download: a popup that starts one and closes would lose the
  // file. The user can still close the window. An Electron app's closes when
  // the app says.
  if (downloads_asking_ > 0 && !app_page_) {
    LOG(INFO) << "domicile: a <webview>'s page asked to close; its window "
                 "waits for where its download goes.";
    closes_once_answered_ = true;
    return;
  }
  LOG(INFO) << "domicile: a <webview>'s page asked to close.";
  // window.close() runs no unload first.
  if (unloaded_to_close_) {
    Close();
  } else {
    CloseOnceUnloaded();
  }
}

void WebViewGuest::AskToClose() {
  StopWaitingToBeShown();
  // Content gives a page 500 ms to answer its beforeunload, and counts the time
  // the question is up. After that NeedToFireBeforeUnload is false, as for a
  // page that hangs, and the window would close unanswered.
  if (dialogs_.IsAskingToUnload()) {
    // The beforeunload guard greps for this.
    LOG(INFO) << "domicile: a <webview>'s page is still asking to stay; its "
                 "window waits for the answer.";
    // Another's question, such as a reload's, whose answer closes nothing.
    if (!asked_to_close_) {
      dialogs_.WhenItLeaves(base::BindOnce(&WebViewGuest::CloseOnceUnloaded,
                                           weak_factory_.GetWeakPtr()));
    }
    return;
  }
  if (guest_contents_->NeedToFireBeforeUnload()) {
    // The beforeunload guard greps for this.
    LOG(INFO) << "domicile: asked a <webview>'s page whether it may close.";
    asked_to_close_ = true;
    guest_contents_->DispatchBeforeUnload(/*auto_cancel=*/false);
  } else {
    CloseOnceUnloaded();
  }
}

void WebViewGuest::CloseOnceUnloaded() {
  if (is_app_page()) {
    unloaded_to_close_ = true;
    guest_contents_->ClosePage();
  } else {
    Close();
  }
}

void WebViewGuest::UnloadForExit(base::OnceClosure unloaded) {
  unloading_for_exit_ = true;
  unloaded_for_exit_.ReplaceClosure(std::move(unloaded));
  StopWaitingToBeShown();
  guest_contents_->ClosePage();
}

void WebViewGuest::BeforeUnloadFired(content::WebContents* tab,
                                     bool proceed,
                                     bool* proceed_to_fire_unload) {
  *proceed_to_fire_unload = proceed;
  if (!std::exchange(asked_to_close_, false)) {
    return;
  }
  if (proceed) {
    if (is_app_page()) {
      // As CloseOnceUnloaded, but content calls ClosePage itself.
      unloaded_to_close_ = true;
    } else {
      Close();
    }
  } else {
    LOG(INFO) << "domicile: a <webview>'s page stayed open.";
  }
}

void WebViewGuest::Close() {
  if (window_id_.empty()) {
    client_->CloseRequested();
  } else {
    Host().Close(*guest_contents_->GetBrowserContext(), window_id_);
  }
}

bool WebViewGuest::CanEnterFullscreenModeForTab(
    content::RenderFrameHost* requesting_frame) {
  return guest_contents_->ContainsOrIsFocusedWebContents();
}

void WebViewGuest::EnterFullscreenModeForTab(
    content::RenderFrameHost* requesting_frame,
    const blink::mojom::FullscreenOptions& options) {
  SetPageFullscreen(true);
}

void WebViewGuest::ExitFullscreenModeForTab(
    content::WebContents* web_contents) {
  SetPageFullscreen(false);
}

bool WebViewGuest::IsFullscreenForTabOrPending(
    const content::WebContents* web_contents) {
  return page_fullscreen_;
}

blink::mojom::DisplayMode WebViewGuest::GetDisplayMode(
    const content::WebContents* web_contents) {
  return web_app_ ? blink::mojom::DisplayMode::kStandalone
                  : blink::mojom::DisplayMode::kBrowser;
}

void WebViewGuest::SetPageFullscreen(bool fullscreen) {
  if (fullscreen == page_fullscreen_) {
    return;
  }
  page_fullscreen_ = fullscreen;
  // Guards read this line. engine-diagnostics.sh greps for the `domicile:`
  // prefix.
  LOG(INFO) << "domicile: a <webview>'s page "
            << (fullscreen ? "entered" : "left") << " fullscreen.";
  // The renderer finishes requestFullscreen() or exitFullscreen() when its
  // visual properties say so. Nothing resizes the guest by itself, so send
  // them now.
  guest_contents_->GetPrimaryMainFrame()
      ->GetRenderViewHost()
      ->GetWidget()
      ->SynchronizeVisualProperties();
  client_->PageFullscreenChanged(fullscreen);
  if (fullscreen) {
    left_fullscreen_check_.Stop();
  } else {
    left_fullscreen_check_.Start(
        FROM_HERE, kLeavesFullscreenWithin,
        base::BindOnce(&WebViewGuest::CheckLeftFullscreen,
                       weak_factory_.GetWeakPtr()));
  }
}

void WebViewGuest::CheckLeftFullscreen() {
  CHECK(!page_fullscreen_);
  content::RenderFrameHost& frame = *guest_contents_->GetPrimaryMainFrame();
  // The main frame's document holds the <iframe> when a frame in it is
  // fullscreen, so one read covers the whole page.
  frame.ExecuteJavaScriptInIsolatedWorld(
      u"document.fullscreenElement !== null",
      base::BindOnce(&WebViewGuest::FullscreenChecked,
                     weak_factory_.GetWeakPtr(), frame.GetWeakDocumentPtr()),
      kChromeInternalWorld);
}

void WebViewGuest::FullscreenChecked(content::WeakDocumentPtr document,
                                     base::Value held) {
  if (page_fullscreen_ ||
      document.AsRenderFrameHostIfValid() !=
          guest_contents_->GetPrimaryMainFrame() ||
      held != base::Value(true)) {
    return;
  }
  // What the renderer was last told, for the report: whether the grant it
  // waits on went out, and the size it lays the page out at.
  content::RenderWidgetHostView* view =
      guest_contents_->GetPrimaryMainFrame()->GetView();
  LOG(ERROR) << "domicile: a <webview>'s page is still fullscreen "
             << kLeavesFullscreenWithin << " after it left. Its widget is "
             << (view ? view->GetViewBounds().size().ToString()
                      : std::string("gone"))
             << (view && view->IsShowing() ? ", showing" : ", hidden")
             << "; the renderer leaves when its visual properties drop the "
                "grant, so they never reached it or it never applied them.";
  DeskFaults::Get().Report(
      "A page stayed in fullscreen after leaving it, so its window may look "
      "stuck.");
}

void WebViewGuest::ScreenWakeLockChanged(content::WebContents* source,
                                         bool held) {
  wake_lock_ = held;
  // Guards read this line. engine-diagnostics.sh greps for the `domicile:`
  // prefix.
  LOG(INFO) << "domicile: a <webview>'s page "
            << (held ? "keeps" : "stopped keeping") << " the screens on.";
  client_->WakeLockChanged(KeepsScreensOn());
}

void WebViewGuest::WakeLockInside(bool held) {
  wake_locks_inside_ += held ? 1 : -1;
  CHECK_GE(wake_locks_inside_, 0);
  client_->WakeLockChanged(KeepsScreensOn());
}

void WebViewGuest::ActivateContents(content::WebContents* contents) {
  LOG(INFO) << "domicile: a <webview>'s page asked to be in front.";
  client_->FocusRequested();
}

content::PictureInPictureResult WebViewGuest::EnterPictureInPicture(
    content::WebContents* web_contents) {
  LOG(INFO) << "domicile: a <webview>'s page put a video in "
               "picture-in-picture.";
  return content::PictureInPictureResult::kSuccess;
}

void WebViewGuest::EnableAutoResize() {
  if (!extension_popup_) {
    return;
  }
  // ExtensionPopup's kMinSize and kMaxSize. Chrome gives a popup the whole
  // maximum on Wayland, which tells it nothing of where it sits on screen.
  constexpr gfx::Size kMinSize(25, 25);
  constexpr gfx::Size kMaxSize(800, 600);
  LOG(INFO) << "domicile: sizing an extension popup's page from its content.";
  guest_contents_->GetPrimaryMainFrame()->GetView()->EnableAutoResize(
      kMinSize, kMaxSize);
}

void WebViewGuest::ResizeDueToAutoResize(content::WebContents* web_contents,
                                         const gfx::Size& new_size) {
  LOG(INFO) << "domicile: an extension popup's page sized itself to "
            << new_size.ToString() << ".";
  content_size_ = new_size;
  client_->ContentSizeChanged(new_size.width(), new_size.height());
}

void WebViewGuest::RequestFocus() {
  LOG(INFO) << "domicile: asked for a <webview> in front.";
  client_->FocusRequested();
}

void WebViewGuest::RequestClose() {
  LOG(INFO) << "domicile: an extension asked to close a <webview>.";
  Close();
}

void WebViewGuest::EndPage() {
  CHECK(window_id_.empty());
  LOG(INFO) << "domicile: a <webview>'s page closes with its profile.";
  client_->CloseRequested();
  if (self_owned_) {
    // Destroys the page, and this in WebContentsDestroyed.
    std::unique_ptr<content::WebContents> page =
        guest_contents_->GetOuterWebContents()->TakeInnerWebContents(
            content::UnownedInnerWebContentsClient::GetPassKey(),
            guest_contents_);
    return;
  }
  // Not attached yet: Attach drops this. Nothing may reach it meanwhile.
  receiver_.reset();
  owned_guest_contents_.reset();
  favicon_reads_.InvalidateWeakPtrs();
  weak_factory_.InvalidateWeakPtrs();
}

// static
bool WebViewGuest::IsOpeningFromLink(content::WebContents& contents) {
  return contents.GetBrowserContext() == g_opening_from_link;
}

// static
WebViewGuest* WebViewGuest::RequestWindow(content::BrowserContext& context,
                                          const GURL& url,
                                          bool behind,
                                          const GuestLoadOptions& load) {
  // guard-extension-tab-partition.sh checks that no app's partition is part of
  // the request.
  if (!url.is_valid()) {
    LOG(WARNING) << "domicile: a browser window was asked for with no address "
                    "to open; refused, and no window is opened.";
    return nullptr;
  }
  LOG(INFO) << "domicile: opened a browser window at "
            << url.possibly_invalid_spec() << " in the profile's own storage.";
  return Host().Open(context, NewWindowFrom::kExtension, url, load,
                     std::nullopt, behind);
}

// static
bool WebViewGuest::RequestPopupWindow(content::BrowserContext& context,
                                      int window_id,
                                      const GURL& url,
                                      int width,
                                      int height,
                                      const GuestLoadOptions& load) {
  // guard-webview-popup-window.sh reads this to tell "never asked" from
  // "asked but nothing opened".
  LOG(INFO) << "domicile: an extension asked for popup window " << window_id
            << "; a browser window was opened for it.";
  return Host().OpenPopupWindow(context, window_id, url, width, height, load);
}

base::CallbackListSubscription WebViewGuest::AddFocusedCallback(
    base::RepeatingClosure focused) {
  return focused_callbacks_.Add(std::move(focused));
}

void WebViewGuest::Focused() {
  // This page and the guests it is in: an app's window, for a page in the
  // app's own <webview>. The pages in this one's <webview>s stay fast with it.
  // See UnfocusedWebViews::Focus.
  std::set<const void*> focused;
  for (const WebViewGuest* guest = this; guest != nullptr;
       guest = guest->OwnerGuest()) {
    focused.insert(guest);
  }
  UnfocusedWebViews::Get().Focus(std::move(focused));
  focused_callbacks_.Notify();
}

void WebViewGuest::SetUnseen(bool unseen) {
  CHECK(guest_contents_);
  if (unseen == unseen_) {
    return;
  }
  unseen_ = unseen;
  UnseenChanged().Run(*guest_contents_, unseen);
}

void WebViewGuest::ResizedWithoutRenderer(const gfx::Size& size) {
  if (size_hearing_) {
    size_hearing_.Run(size);
  }
}

void WebViewGuest::DecideWindowsWith(WindowOpening opening) {
  window_opening_ = std::move(opening);
}

void WebViewGuest::FindWindowSourcesWith(WindowSourceFinding finding) {
  window_source_finding_ = std::move(finding);
}

void WebViewGuest::TakeContextMenusWith(ContextMenuTaking taking) {
  context_menu_taking_ = std::move(taking);
}

void WebViewGuest::DecideNavigationsWith(NavigationDeciding deciding) {
  navigation_deciding_ = std::move(deciding);
}

void WebViewGuest::DecideUnloadsWith(UnloadDeciding deciding) {
  unload_deciding_ = std::move(deciding);
}

void WebViewGuest::HearSizesWith(SizeHearing hearing) {
  size_hearing_ = std::move(hearing);
}

void WebViewGuest::ReportToApp(base::WeakPtr<AppPage> page) {
  app_page_ = std::move(page);
  // Its app may keep the window hidden, or show it once it has loaded.
  StopWaitingToBeShown();
  // A window an Electron app's page opened may have failed before it was known
  // for the app's, which answers for its certificates.
  if (is_app_page() && reported_page_failure_ &&
      reported_page_failure_->kind ==
          mojom::WebViewPageFailureKind::kCertificate) {
    mojom::WebViewPageFailurePtr failure = reported_page_failure_.Clone();
    failure->can_proceed = false;
    ReportPageFailure(std::move(failure));
  }
}

void WebViewGuest::KeepFullFrameRate() {
  full_frame_rate_ = true;
  UnfocusedWebViews::Get().Untrack(this);
}

void WebViewGuest::OnZoomChanged(
    const zoom::ZoomController::ZoomChangedEventData& data) {
  ReportZoom();
}

void WebViewGuest::OnZoomControllerDestroyed(
    zoom::ZoomController* zoom_controller) {
  zoom_observation_.Reset();
}

zoom::ZoomController& WebViewGuest::Zoom() const {
  CHECK(guest_contents_);
  zoom::ZoomController* zoom =
      zoom::ZoomController::FromWebContents(guest_contents_);
  CHECK(zoom);
  return *zoom;
}

base::CallbackListSubscription WebViewGuest::AddZoomChangedCallback(
    ZoomChangedCallback changed) {
  return zoom_callbacks_.Add(std::move(changed));
}

void WebViewGuest::WebContentsDestroyed() {
  element_picker_.reset();
  page_places_.reset();
  UnfocusedWebViews::Get().Untrack(this);
  zoom_observation_.Reset();
  settings_observation_.Reset();
  went_quiet_.Stop();
  download_manager_observation_.Reset();
  favicon_reports_.Stop();
  description_reads_.Stop();
  extension_keywords_.reset();
  guest_contents_ = nullptr;
  if (private_context_) {
    // The host ends the profile on a later task, not under this page.
    Host().PrivatePageClosed(*std::exchange(private_context_, nullptr));
  }
  if (self_owned_) {
    delete this;
  }
}

void BindWebViewGuestHost(
    content::RenderFrameHost* frame,
    mojo::PendingReceiver<mojom::WebViewGuestHost> receiver,
    GuestCreatedCallback created,
    WebViewEmbedder embedder,
    MayCallback may) {
  // A DocumentService deletes itself with the document.
  base::MakeSelfDeleting<WebViewGuestHost>(*frame, std::move(receiver),
                                           std::move(created), embedder,
                                           std::move(may));
}

}  // namespace domicile
