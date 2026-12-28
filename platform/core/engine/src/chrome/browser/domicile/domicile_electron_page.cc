// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_electron_page.h"

#include <algorithm>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/command_line.h"
#include "base/containers/flat_map.h"
#include "base/containers/flat_set.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/json/json_writer.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/raw_ref.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/strings/utf_string_conversions.h"
#include "base/supports_user_data.h"
#include "base/task/sequenced_task_runner.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "chrome/browser/domicile/domicile_browser_windows.h"
#include "chrome/browser/domicile/domicile_electron_page_control.h"
#include "chrome/browser/domicile/domicile_window_controller.h"
#include "components/domicile/browser/electron_downloads.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/frame_edits.h"
#include "components/domicile/browser/placeholder_stage.h"
#include "components/domicile/browser/render_process.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/common/electron_node_switches.h"
#include "components/domicile/common/web_view_names.h"
#include "components/domicile/mojom/web_view_names.mojom-shared.h"
#include "components/download/public/common/download_item.h"
#include "components/download/public/common/download_url_parameters.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/download_item_utils.h"
#include "content/public/browser/download_request_utils.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/host_zoom_map.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/navigation_entry.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/page.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/security_principal.h"
#include "content/public/browser/site_instance.h"
#include "content/public/browser/web_contents.h"
#include "content/public/common/content_switches.h"
#include "content/public/common/result_codes.h"
#include "content/public/common/stop_find_action.h"
#include "content/public/common/url_constants.h"
#include "extensions/common/constants.h"
#include "media/base/mime_util.h"
#include "mojo/public/cpp/bindings/associated_receiver.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "mojo/public/cpp/bindings/message.h"
#include "mojo/public/cpp/bindings/pending_associated_remote.h"
#include "net/base/net_errors.h"
#include "net/http/http_response_headers.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "sandbox/policy/switches.h"
#include "services/network/public/mojom/client_security_state.mojom.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "third_party/blink/public/common/associated_interfaces/associated_interface_provider.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "third_party/blink/public/common/input/web_touch_event.h"
#include "third_party/blink/public/common/page/page_zoom.h"
#include "third_party/blink/public/common/switches.h"
#include "third_party/blink/public/common/tokens/tokens.h"
#include "third_party/blink/public/common/web_preferences/web_preferences.h"
#include "third_party/blink/public/mojom/frame/find_in_page.mojom.h"
#include "ui/gfx/geometry/point_conversions.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

// What webContents.downloadURL's requests are.
constexpr net::NetworkTrafficAnnotationTag kDownloadAnnotation =
    net::DefineNetworkTrafficAnnotation("domicile_electron_download", R"(
      semantics {
        sender: "Domicile Electron page"
        description:
          "An Electron app's webContents.downloadURL: a file the app saves, "
          "such as an attachment."
        trigger: "The Electron app calls webContents.downloadURL."
        data: "The page's cookies for the address, and headers the app gives."
        destination: WEBSITE
      }
      policy {
        cookies_allowed: YES
        cookies_store: "The app's session."
        setting: "None: the Electron app asks for it."
        policy_exception_justification: "The app's own request."
      })");

// Why a page's message goes no further.
constexpr char kUnreadable[] = "it is not JSON, or nests too deep";

// An ElectronAnswer that answers the page: true and the result as JSON, or
// false and why it failed.
ElectronAnswer Answering(
    base::OnceCallback<void(bool, const std::string&)> callback) {
  return base::BindOnce(
      [](base::OnceCallback<void(bool, const std::string&)> callback,
         base::expected<base::Value, std::string> answer) {
        if (!answer.has_value()) {
          std::move(callback).Run(false, answer.error());
          return;
        }
        std::optional<std::string> json = base::WriteJson(*answer);
        // Parsed from the app's JSON, so it writes.
        CHECK(json.has_value());
        std::move(callback).Run(true, *json);
      },
      std::move(callback));
}

// A SiteInstance a Node page's navigation goes into that has no renderer
// yet. By id, so one the navigation dropped leaves nothing dangling.
struct PendingNodeSite {
  content::SiteInstanceId id;
  GURL site_url;
};

// The pending sites, at most a few: a navigation gets its renderer at once.
std::vector<PendingNodeSite>& PendingNodeSites() {
  static base::NoDestructor<std::vector<PendingNodeSite>> pending;
  return *pending;
}
constexpr size_t kMostPendingNodeSites = 16;

// Marks `host`, a renderer a Node page's navigation goes to, to start for
// Node. One that started already, sandboxed, the page's commit then ends.
void MarkForNode(content::RenderProcessHost& host);

// Marks a renderer a Node page's navigation goes to, before it starts.
const char kForNodeKey[] = "domicile-electron-node-pending";
// Marks a renderer started for a Node page.
const char kNodeRendererKey[] = "domicile-electron-node-renderer";

// `frame` as Electron's events name a frame.
ElectronFrame FrameOf(content::RenderFrameHost& frame) {
  return ElectronFrame{.process = frame.GetProcess()->GetDeprecatedID(),
                       .routing = frame.GetRoutingID()};
}

std::optional<ElectronFrame> FrameOf(content::RenderFrameHost* frame) {
  return frame != nullptr ? std::optional<ElectronFrame>(FrameOf(*frame))
                          : std::nullopt;
}

// Whether `url` is a page of the browser's own, or of an extension.
bool IsBrowsersOwn(const GURL& url) {
  return url.SchemeIs(content::kChromeUIScheme) ||
         url.SchemeIs(content::kChromeUIUntrustedScheme) ||
         url.SchemeIs(content::kChromeDevToolsScheme) ||
         url.SchemeIs(extensions::kExtensionScheme);
}

// Whether `navigation` is in the page the window shows, rather than one
// prerendering or a fenced frame's.
bool InShownPage(content::NavigationHandle& navigation) {
  return navigation.IsInMainFrame()
             ? navigation.IsInPrimaryMainFrame()
             : navigation.GetParentFrame()->GetPage().IsPrimary();
}

// `navigation` as Electron's navigation events describe it. Its frame is the
// one it commits in once it has, and the frame's document before.
ElectronNavigation NavigationOf(content::NavigationHandle& navigation) {
  content::RenderFrameHost* frame =
      navigation.HasCommitted()
          ? navigation.GetRenderFrameHost()
          : content::RenderFrameHost::FromID(
                navigation.GetPreviousRenderFrameHostId());
  const std::optional<blink::LocalFrameToken>& initiator =
      navigation.GetInitiatorFrameToken();
  return ElectronNavigation{
      .url = navigation.GetURL(),
      .same_document = navigation.IsSameDocument(),
      .main_frame = navigation.IsInMainFrame(),
      .frame = FrameOf(frame),
      .initiator =
          initiator.has_value()
              ? FrameOf(content::RenderFrameHost::FromFrameToken(
                    content::GlobalRenderFrameHostToken(
                        navigation.GetInitiatorProcessId(), *initiator)))
              : std::nullopt,
  };
}

mojom::ElectronNodePtr ToMojom(const ElectronNode& node) {
  return mojom::ElectronNode::New(node.preloads, node.integration,
                                  node.context_isolation, node.app_path,
                                  base::flat_map<std::string, std::string>(
                                      node.env.begin(), node.env.end()));
}

}  // namespace

// One document's end of ElectronFrameHost. It outlives the commit that replaces
// the document, which still runs `pagehide`, `unload` and process's `exit`
// after it: what those send reaches the app.
class ElectronPage::Document final : public mojom::ElectronFrameHost {
 public:
  Document(ElectronPage& page, content::RenderFrameHost& frame)
      : page_(page),
        frame_(frame.GetGlobalId()),
        left_frame_(FrameOf(frame)),
        in_frame_(frame.IsInPrimaryMainFrame()
                      ? std::nullopt
                      : std::optional<ElectronFrame>(FrameOf(frame))) {}
  Document(const Document&) = delete;
  Document& operator=(const Document&) = delete;
  ~Document() override = default;

  mojo::PendingAssociatedRemote<mojom::ElectronFrameHost> Bind() {
    return receiver_.BindNewEndpointAndPassRemote();
  }

  // Another document is about to replace this one. `left` runs once its
  // renderer lets go of it, and may destroy this.
  void Leave(base::OnceClosure left) {
    leaving_ = true;
    receiver_.set_disconnect_handler(std::move(left));
  }

  // `gone` runs once its renderer lets go of it, and may destroy this.
  void OnGone(base::OnceClosure gone) {
    receiver_.set_disconnect_handler(std::move(gone));
  }

  // mojom::ElectronFrameHost:
  void Send(const std::string& channel, const std::string& args_json) override {
    page_->Send(channel, args_json, in_frame_, Left());
  }
  void Invoke(const std::string& channel,
              const std::string& args_json,
              InvokeCallback callback) override {
    page_->Invoke(channel, args_json, in_frame_, Left(),
                  base::BindOnce(&Document::Answer, weak_factory_.GetWeakPtr(),
                                 std::move(callback)));
  }
  void SendSync(const std::string& channel,
                const std::string& args_json,
                SendSyncCallback callback) override {
    page_->SendSync(channel, args_json, in_frame_, Left(), std::move(callback));
  }
  // The app forgot a leaving document's ports.
  void Post(const std::string& channel,
            const std::string& message_json,
            const std::vector<std::string>& ports) override {
    if ((ports.empty() || MayHavePorts()) && (!leaving_ || ports.empty())) {
      page_->Post(channel, message_json, ports, in_frame_, Left());
    }
  }
  void PostToPort(const std::string& port,
                  const std::string& data_json) override {
    if (MayHavePorts() && !leaving_) {
      page_->PostToPort(port, data_json);
    }
  }
  void PortClosed(const std::string& port) override {
    if (MayHavePorts() && !leaving_) {
      page_->PortClosed(port);
    }
  }
  void PreloadFailed(const std::string& name,
                     const std::string& message,
                     const std::string& stack) override {
    page_->PreloadFailed(name, message, stack);
  }
  void ShowWebview(const blink::LocalFrameToken& placeholder,
                   int32_t window,
                   ShowWebviewCallback callback) override {
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(frame_);
    std::move(callback).Run(!leaving_ && frame != nullptr &&
                            page_->ShowWebview(*frame, placeholder, window));
  }
  void SetZoomLevel(double level) override {
    // Blink kept it to these, so any other is no page's. NaN is in no range.
    if (!(level >=
              blink::ZoomFactorToZoomLevel(blink::kMinimumBrowserZoomFactor) &&
          level <=
              blink::ZoomFactorToZoomLevel(blink::kMaximumBrowserZoomFactor))) {
      receiver_.ReportBadMessage("ElectronFrameHost: no such zoom level");
      return;
    }
    // Null once a leaving page's frame has gone. A page zooms whole, from any
    // frame in it.
    if (content::RenderFrameHost* frame =
            content::RenderFrameHost::FromID(frame_)) {
      content::RenderFrameHost* page = frame->GetOutermostMainFrame();
      content::HostZoomMap::Get(page->GetSiteInstance())
          ->SetTemporaryZoomLevel(page->GetGlobalId(), level);
    }
  }

 private:
  // This document, once another has replaced it: nothing before that commits,
  // as this one is still the page. By its frame's id, as Electron finds a
  // sender's frame. A frame that went before its last message came names no
  // site. Nothing says when a frame's own document leaves, so that is asked
  // each time.
  std::optional<ElectronLeavingPage> Left() const {
    if (!leaving_ && !in_frame_.has_value()) {
      return std::nullopt;
    }
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(frame_);
    if (frame != nullptr && frame->IsActive()) {
      return std::nullopt;
    }
    return ElectronLeavingPage{
        .frame = left_frame_,
        .url = frame ? frame->GetLastCommittedURL().possibly_invalid_spec()
                     : std::string(),
        .origin = (frame ? frame->GetLastCommittedOrigin() : url::Origin())
                      .Serialize()};
  }

  // Whether it is the main frame's, after reporting the renderer when it isn't:
  // the app knows a page's ports by names each document counts from 1, so the
  // preload posts none from a frame.
  bool MayHavePorts() {
    if (in_frame_.has_value()) {
      receiver_.ReportBadMessage("ElectronFrameHost: a port in a page's frame");
    }
    return !in_frame_.has_value();
  }

  void Answer(InvokeCallback callback, bool ok, const std::string& answer) {
    if (leaving_) {
      unanswered_.push_back(std::move(callback));
    } else {
      std::move(callback).Run(ok, answer);
    }
  }

  const raw_ref<ElectronPage> page_;
  // Its frame.
  const content::GlobalRenderFrameHostId frame_;
  // That frame, as the app knows it once this document has left it.
  const ElectronFrame left_frame_;
  // That frame, as the app knows it; none for the main frame.
  const std::optional<ElectronFrame> in_frame_;
  bool leaving_ = false;
  // The invokes answered as it left. Mojo takes a dropped answer only once the
  // receiver is gone, so this is declared before it.
  std::vector<InvokeCallback> unanswered_;
  mojo::AssociatedReceiver<mojom::ElectronFrameHost> receiver_{this};
  base::WeakPtrFactory<Document> weak_factory_{this};
};

ElectronPage::ElectronPage(content::WebContents* contents,
                           std::string preload,
                           bool context_isolation,
                           std::vector<std::string> arguments,
                           std::optional<ElectronNode> node,
                           ElectronPageCalls calls,
                           base::WeakPtr<ElectronSession> session,
                           RunsWith runs_with)
    : content::WebContentsObserver(contents),
      content::WebContentsUserData<ElectronPage>(*contents),
      preload_(std::move(preload)),
      context_isolation_(context_isolation),
      arguments_(std::move(arguments)),
      node_(std::move(node)),
      calls_(std::move(calls)),
      session_(std::move(session)),
      runs_with_(std::move(runs_with)) {
  // The protocol keeps a Node page's preloads in node_->preloads.
  CHECK(!node_.has_value() || preload_.empty());
  download_manager_observation_.Observe(
      contents->GetBrowserContext()->GetDownloadManager());
}

ElectronPage::~ElectronPage() = default;

// static
void ElectronPage::Attach(content::WebContents& contents,
                          std::string preload,
                          bool context_isolation,
                          std::vector<std::string> arguments,
                          std::optional<ElectronNode> node,
                          ElectronPageCalls calls,
                          base::WeakPtr<ElectronSession> session,
                          RunsWith runs_with) {
  CHECK(!FromWebContents(&contents));
  CreateForWebContents(&contents, std::move(preload), context_isolation,
                       std::move(arguments), std::move(node), std::move(calls),
                       std::move(session), std::move(runs_with));
  // They were worked out before it was an Electron window's.
  contents.OnWebPreferencesChanged();
}

// static
void ElectronPage::OverrideWebPreferences(
    content::WebContents& contents,
    blink::web_pref::WebPreferences& prefs) {
  const ElectronPage* page = FromWebContents(&contents);
  if (page) {
    prefs.allow_file_access_from_file_urls = true;
    prefs.allow_universal_access_from_file_urls = true;
    prefs.web_security_enabled = page->runs_with_.web_security;
    prefs.javascript_enabled =
        prefs.javascript_enabled && page->runs_with_.javascript;
  }
}

// static
void ElectronPage::OverrideURLLoaderFactoryParams(
    network::mojom::URLLoaderFactoryParams& params) {
  // Neither the browser's own requests nor a shared or service worker's, which
  // have no top frame and which Electron holds to the same-origin policy too.
  if (params.process_id.is_browser() || !params.top_frame_id.has_value()) {
    return;
  }
  content::RenderFrameHost* frame = content::RenderFrameHost::FromFrameToken(
      content::GlobalRenderFrameHostToken(
          params.process_id.GetUnsafeValue(),
          blink::LocalFrameToken(*params.top_frame_id)));
  if (!frame) {
    return;
  }
  const ElectronPage* page =
      FromWebContents(content::WebContents::FromRenderFrameHost(frame));
  if (!page) {
    return;
  }
  // Electron has no Local Network Access checks. domicile_permissions.cc
  // answers those that don't go through this factory.
  if (params.client_security_state) {
    params.client_security_state->local_network_access_request_policy =
        network::mojom::LocalNetworkAccessRequestPolicy::kAllow;
  }
  if (!page->runs_with_.web_security) {
    params.disable_web_security = true;
    params.is_orb_enabled = false;
  }
}

// static
void ElectronPage::MainFrameNavigatesInto(
    content::RenderFrameHost& frame,
    content::SiteInstance& site_instance) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(&frame);
  ElectronPage* page = contents ? FromWebContents(contents) : nullptr;
  // A prerendering page has no preload; only the window's own page has Node.
  if (page == nullptr || !page->node_.has_value() ||
      !frame.IsInPrimaryMainFrame()) {
    return;
  }
  if (site_instance.HasProcess()) {
    MarkForNode(*site_instance.GetProcess());
    return;
  }
  std::vector<PendingNodeSite>& pending = PendingNodeSites();
  std::erase_if(pending, [&](const PendingNodeSite& site) {
    return site.id == site_instance.GetId();
  });
  if (pending.size() >= kMostPendingNodeSites) {
    // Navigations that never got a renderer.
    pending.erase(pending.begin());
  }
  pending.push_back(
      {.id = site_instance.GetId(),
       .site_url =
           site_instance.GetSecurityPrincipal().GetDeprecatedSiteURL()});
}

// static
void ElectronPage::SiteInstanceGotProcess(
    content::SiteInstance& site_instance) {
  if (std::erase_if(PendingNodeSites(), [&](const PendingNodeSite& site) {
        return site.id == site_instance.GetId();
      }) > 0) {
    MarkForNode(*site_instance.GetProcess());
  }
}

// static
bool ElectronPage::RefusesSpareRenderer(const GURL& site_url) {
  return std::ranges::any_of(
      PendingNodeSites(),
      [&](const PendingNodeSite& site) { return site.site_url == site_url; });
}

// static
bool ElectronPage::IsSuitableHost(content::RenderProcessHost& host,
                                  const GURL& site_url) {
  return !RefusesSpareRenderer(site_url) || IsForNode(host);
}

namespace {

void MarkForNode(content::RenderProcessHost& host) {
  if (host.IsInitializedAndNotDead() && !ElectronPage::IsNodeRenderer(host)) {
    // Its page commits into a sandboxed renderer, which
    // ReadyToCommitNavigation then ends.
    LOG(ERROR) << "domicile: an Electron page with Node.js navigates into "
                  "renderer "
               << host.GetDeprecatedID()
               << ", which started sandboxed, without Node.js.";
    return;
  }
  if (!host.GetUserData(kForNodeKey)) {
    host.SetUserData(kForNodeKey,
                     std::make_unique<base::SupportsUserData::Data>());
  }
}

}  // namespace

// static
void ElectronPage::AppendRendererSwitches(content::RenderProcessHost& host,
                                          base::CommandLine& command_line) {
  if (!host.GetUserData(kForNodeKey)) {
    return;
  }
  host.SetUserData(kNodeRendererKey,
                   std::make_unique<base::SupportsUserData::Data>());
  command_line.AppendSwitch(sandbox::policy::switches::kNoSandbox);
  command_line.AppendSwitch(switches::kNoZygote);
  command_line.AppendSwitch(kDomicileElectronNodeSwitch);
  const std::string js_flags =
      command_line.GetSwitchValueASCII(blink::switches::kJavaScriptFlags);
  command_line.AppendSwitchASCII(
      blink::switches::kJavaScriptFlags,
      js_flags.empty() ? std::string(kElectronNodeJsFlag)
                       : base::StrCat({js_flags, " ", kElectronNodeJsFlag}));
  LOG(INFO) << "domicile: renderer " << host.GetDeprecatedID()
            << " starts for an Electron page with Node.js, unsandboxed.";
}

// static
bool ElectronPage::IsNodeRenderer(content::RenderProcessHost& host) {
  return host.GetUserData(kNodeRendererKey) != nullptr;
}

// static
bool ElectronPage::IsForNode(content::RenderProcessHost& host) {
  return host.GetUserData(kForNodeKey) != nullptr || IsNodeRenderer(host);
}

bool ElectronPage::HasPreload() const {
  return !preload_.empty() || node_.has_value();
}

// static
base::WeakPtr<ElectronSession> ElectronPage::SessionOf(
    content::WebContents& contents) {
  ElectronPage* page = FromWebContents(&contents);
  if (page == nullptr) {
    return nullptr;
  }
  return page->session_;
}

void ElectronPage::OnDownloadCreated(content::DownloadManager* manager,
                                     download::DownloadItem* item) {
  if (content::DownloadItemUtils::GetWebContents(item) != web_contents() ||
      !session_) {
    return;
  }
  const WebViewGuest* guest = WebViewGuest::FromWebContents(web_contents());
  CHECK(guest) << "domicile: an Electron page is always a <webview>'s";
  MarkElectronDownload(*item, session_, guest->window_id());
}

void ElectronPage::ManagerGoingDown(content::DownloadManager* manager) {
  download_manager_observation_.Reset();
}

void ElectronPage::Adopted(base::OnceClosure loaded) {
  content::WebContents& contents = *web_contents();
  content::RenderFrameHost& frame = *contents.GetPrimaryMainFrame();
  const bool navigating = contents.HasUncommittedNavigationInPrimaryMainFrame();
  if (!navigating && frame.IsRenderFrameLive()) {
    BindFrame(frame);
  }
  const bool has_loaded =
      !navigating && !contents.IsLoading() &&
      contents.IsDocumentOnLoadCompletedInPrimaryMainFrame();
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE,
      base::BindOnce(
          [](base::WeakPtr<ElectronPage> page, base::OnceClosure loaded) {
            if (page) {
              page->ReportState();
              std::move(loaded).Run();
            }
          },
          weak_factory_.GetWeakPtr(),
          has_loaded ? std::move(loaded) : base::DoNothing()));
}

void ElectronPage::BindFrame(content::RenderFrameHost& frame) {
  frame.GetRemoteAssociatedInterfaces()->GetInterface(&frame_);
}

void ElectronPage::Deliver(const std::string& channel,
                           const std::string& args_json,
                           const std::optional<ElectronFrame>& frame) {
  // Without a preload there is no ipcRenderer to hear it, as in Electron.
  if (frame.has_value()) {
    if (const auto found = in_frames_.find(*frame); found != in_frames_.end()) {
      found->second.renderer->Deliver(channel, args_json);
    }
  } else if (frame_.is_bound()) {
    frame_->Deliver(channel, args_json);
  }
}

void ElectronPage::DeliverPost(const std::string& channel,
                               const std::string& message_json,
                               const std::vector<std::string>& ports) {
  if (frame_.is_bound()) {
    frame_->DeliverPost(channel, message_json, ports);
  }
}

void ElectronPage::DeliverToPort(const std::string& port,
                                 const std::string& data_json) {
  if (frame_.is_bound()) {
    frame_->DeliverToPort(port, data_json);
  }
}

void ElectronPage::ClosePort(const std::string& port) {
  if (frame_.is_bound()) {
    frame_->ClosePort(port);
  }
}

void ElectronPage::MenuClicked(int command) {
  calls_.menu_clicked.Run(command);
}

void ElectronPage::WindowStateChanged(ElectronWindowState state) {
  if (state != window_state_) {
    window_state_ = state;
    calls_.window_state.Run(state);
  }
}

void ElectronPage::CloseAsked() {
  calls_.close_asked.Run();
}

void ElectronPage::GoToIndex(int index) {
  content::NavigationController& controller = web_contents()->GetController();
  if (index < controller.GetEntryCount()) {
    controller.GoToIndex(index);
  }
}

void ElectronPage::ClearHistory() {
  content::NavigationController& controller = web_contents()->GetController();
  if (controller.CanPruneAllButLastCommitted()) {
    controller.PruneAllButLastCommitted();
  }
}

void ElectronPage::RemoveHistoryEntry(int index) {
  content::NavigationController& controller = web_contents()->GetController();
  const bool removed = index < controller.GetEntryCount() &&
                       controller.RemoveEntryAtIndex(index);
  if (!removed) {
    // The history changed after the app last heard it.
    LOG(WARNING) << "domicile: an Electron page's history has no entry "
                 << index << " to remove, or shows it; it stays.";
  }
}

void ElectronPage::DecideFor(WebViewGuest& guest) {
  guest.DecideNavigationsWith(base::BindRepeating(&ElectronPage::AskToNavigate,
                                                  weak_factory_.GetWeakPtr()));
  guest.DecideUnloadsWith(base::BindRepeating(&ElectronPage::AskToUnload,
                                              weak_factory_.GetWeakPtr()));
}

void ElectronPage::HearSizesFrom(WebViewGuest& guest) {
  guest.HearSizesWith(base::BindRepeating(&ElectronPage::ResizedWithoutRenderer,
                                          weak_factory_.GetWeakPtr()));
}

void ElectronPage::AskToNavigate(
    content::NavigationHandle& navigation,
    bool redirect,
    base::OnceCallback<void(bool proceed)> answered) {
  if (!InShownPage(navigation)) {
    std::move(answered).Run(true);
    return;
  }
  // An app that went drops the call: its window closes, and the navigation
  // goes nowhere.
  calls_.will_navigate.Run(
      NavigationOf(navigation), redirect,
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(answered), false));
}

void ElectronPage::AskToUnload(base::OnceCallback<void(bool unload)> answered) {
  // An app that went drops the call: its window closes, and the page with it.
  calls_.will_prevent_unload.Run(
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(answered), true));
}

void ElectronPage::DidStartNavigation(content::NavigationHandle* navigation) {
  if (InShownPage(*navigation)) {
    calls_.navigation_started.Run(NavigationOf(*navigation));
  }
}

void ElectronPage::DidRedirectNavigation(
    content::NavigationHandle* navigation) {
  if (InShownPage(*navigation)) {
    calls_.navigation_redirected.Run(NavigationOf(*navigation));
  }
}

void ElectronPage::DidFinishNavigation(content::NavigationHandle* navigation) {
  // As Electron: a navigation that committed nothing, as one canceled or
  // replaced, says nothing more.
  if (!navigation->HasCommitted() || !InShownPage(*navigation)) {
    return;
  }
  // A new window's first about:blank, which its renderer commits by itself, or
  // a page about to commit as the app allowed its window: neither came through
  // ReadyToCommitNavigation.
  if (!frame_.is_bound() && navigation->IsInPrimaryMainFrame()) {
    BindFrame(*navigation->GetRenderFrameHost());
  }
  ElectronNavigation navigated = NavigationOf(*navigation);
  if (navigation->IsErrorPage()) {
    const int error = static_cast<int>(navigation->GetNetErrorCode());
    calls_.load_failed.Run(
        ElectronLoadFailure{.url = std::move(navigated.url),
                            .main_frame = navigated.main_frame,
                            .frame = navigated.frame,
                            .error_code = error,
                            .error_description = net::ErrorToShortString(error),
                            .provisional = true});
    return;
  }
  const net::HttpResponseHeaders* headers = navigation->GetResponseHeaders();
  const url::Origin& origin =
      navigation->GetRenderFrameHost()->GetLastCommittedOrigin();
  calls_.navigation_committed.Run(ElectronNavigationCommit{
      .navigation = std::move(navigated),
      .origin = origin.Serialize(),
      .http_response_code = headers ? headers->response_code() : -1,
      .http_status_text = headers ? headers->GetStatusText() : std::string()});
}

void ElectronPage::DidFailLoad(content::RenderFrameHost* frame,
                               const GURL& url,
                               int error_code) {
  // Blink cancels a media page's own load, as its player asks for the file
  // itself: no failure, as in Electron.
  if (error_code == net::ERR_ABORTED &&
      media::IsSupportedMediaMimeType(web_contents()->GetContentsMimeType())) {
    return;
  }
  if (frame->GetPage().IsPrimary()) {
    calls_.load_failed.Run(ElectronLoadFailure{
        .url = url,
        .main_frame = frame->GetParent() == nullptr,
        .frame = FrameOf(*frame),
        .error_code = error_code,
        .error_description = net::ErrorToShortString(error_code),
        .provisional = false});
  }
}

void ElectronPage::RenderFrameCreated(content::RenderFrameHost* frame) {
  // Not a speculative frame a navigation may yet drop, nor one prerendering.
  if (frame->IsActive()) {
    calls_.frame_created.Run(FrameOf(*frame), frame->GetParent() == nullptr);
  }
}

namespace {

// The editor's command for `command`.
mojom::FrameEdit FrameEditOf(ElectronEditCommand command) {
  switch (command) {
    case ElectronEditCommand::kUndo:
      return mojom::FrameEdit::kUndo;
    case ElectronEditCommand::kRedo:
      return mojom::FrameEdit::kRedo;
    case ElectronEditCommand::kCut:
      return mojom::FrameEdit::kCut;
    case ElectronEditCommand::kCopy:
      return mojom::FrameEdit::kCopy;
    case ElectronEditCommand::kPaste:
      return mojom::FrameEdit::kPaste;
    case ElectronEditCommand::kPasteAndMatchStyle:
      return mojom::FrameEdit::kPasteAndMatchStyle;
    case ElectronEditCommand::kDelete:
      return mojom::FrameEdit::kDelete;
    case ElectronEditCommand::kSelectAll:
      return mojom::FrameEdit::kSelectAll;
    case ElectronEditCommand::kUnselect:
      return mojom::FrameEdit::kUnselect;
    case ElectronEditCommand::kCenterSelection:
      return mojom::FrameEdit::kCenterSelection;
  }
}

}  // namespace

void ElectronPage::Edit(ElectronEditCommand command) {
  EditFrame(EditedFrame(), FrameEditOf(command));
}

void ElectronPage::Replace(const std::string& text, bool misspelling) {
  VLOG(1) << "domicile: an Electron app replaces "
          << (misspelling ? "the misspelling" : "the word")
          << " at its page's selection.";
  if (misspelling) {
    ReplaceMisspellingInFrame(EditedFrame(), text);
  } else {
    ReplaceInFrame(EditedFrame(), text);
  }
}

content::RenderFrameHost& ElectronPage::EditedFrame() {
  if (content::RenderFrameHost* focused = web_contents()->GetFocusedFrame()) {
    return *focused;
  }
  content::RenderFrameHost* last = last_focused_.AsRenderFrameHostIfValid();
  return last != nullptr && last->IsActive()
             ? *last
             : *web_contents()->GetPrimaryMainFrame();
}

void ElectronPage::FindInPage(const ElectronFindInPage& find) {
  // Chromium searches a guest through the page that holds it, and the shell's
  // holds none until it lays out the window. Nothing shows to be found yet.
  if (web_contents()->GetOuterWebContents() == nullptr) {
    calls_.found.Run(ElectronFindResult{.request = find.request});
    return;
  }
  auto options = blink::mojom::FindOptions::New();
  options->forward = find.forward;
  options->new_session = !find.find_next;
  options->match_case = find.match_case;
  // The reply can come before Find returns, so the request is known first.
  web_contents()->Find(base::UTF8ToUTF16(find.text), std::move(options),
                       /*skip_delay=*/true, [&](int request_id) {
                         finds_.insert_or_assign(
                             request_id,
                             ElectronFindResult{.request = find.request});
                       });
}

void ElectronPage::StopFindInPage(ElectronStopFindAction action) {
  switch (action) {
    case ElectronStopFindAction::kClearSelection:
      web_contents()->StopFinding(content::STOP_FIND_ACTION_CLEAR_SELECTION);
      return;
    case ElectronStopFindAction::kKeepSelection:
      web_contents()->StopFinding(content::STOP_FIND_ACTION_KEEP_SELECTION);
      return;
    case ElectronStopFindAction::kActivateSelection:
      web_contents()->StopFinding(content::STOP_FIND_ACTION_ACTIVATE_SELECTION);
      return;
  }
}

void ElectronPage::DownloadUrl(const GURL& url,
                               const ElectronHeaders& headers) {
  // The page's own, so OnDownloadCreated tells the app of it.
  std::unique_ptr<download::DownloadUrlParameters> download =
      content::DownloadRequestUtils::CreateDownloadForWebContentsMainFrame(
          web_contents(), url, kDownloadAnnotation);
  for (const auto& [name, value] : headers) {
    download->add_request_header(name, value);
  }
  web_contents()->GetBrowserContext()->GetDownloadManager()->DownloadUrl(
      std::move(download));
}

void ElectronPage::DidReceiveFindReply(int request_id,
                                       int number_of_matches,
                                       const gfx::Rect& selection_rect,
                                       int active_match_ordinal,
                                       bool final_update) {
  const auto find = finds_.find(request_id);
  // Another client's search, as DevTools may run.
  if (find == finds_.end()) {
    return;
  }
  ElectronFindResult& result = find->second;
  // -1 means no change, and an empty rectangle no new selection.
  if (number_of_matches != -1) {
    result.matches = number_of_matches;
  }
  if (active_match_ordinal != -1) {
    result.active_match_ordinal = active_match_ordinal;
  }
  if (!selection_rect.IsEmpty()) {
    result.x = selection_rect.x();
    result.y = selection_rect.y();
    result.width = selection_rect.width();
    result.height = selection_rect.height();
  }
  // Electron says only the last answer, as found-in-page.
  if (final_update) {
    const ElectronFindResult done = result;
    finds_.erase(find);
    calls_.found.Run(done);
  }
}

void ElectronPage::DidGetUserInteraction(const blink::WebInputEvent& event) {
  if (event.GetType() == blink::WebInputEvent::Type::kMouseDown) {
    const auto& mouse = static_cast<const blink::WebMouseEvent&>(event);
    last_press_ = gfx::ToFlooredPoint(mouse.PositionInWidget());
    // Electron's app-command on Linux: the window hears the mouse's back and
    // forward buttons wherever they are pressed in it.
    if (mouse.button == blink::WebPointerProperties::Button::kBack) {
      calls_.app_command.Run(ElectronAppCommand::kBrowserBackward);
    } else if (mouse.button == blink::WebPointerProperties::Button::kForward) {
      calls_.app_command.Run(ElectronAppCommand::kBrowserForward);
    }
  } else if (event.GetType() == blink::WebInputEvent::Type::kTouchStart) {
    const auto& touch = static_cast<const blink::WebTouchEvent&>(event);
    if (touch.touches_length > 0) {
      last_press_ = gfx::ToFlooredPoint(touch.touches[0].PositionInWidget());
    }
  }
}

void ElectronPage::PrimaryMainFrameWasResized(bool width_changed) {
  ReportSize("PrimaryMainFrameWasResized");
}

void ElectronPage::FrameSizeChanged(content::RenderFrameHost* frame,
                                    const gfx::Size& frame_size) {
  if (frame->IsInPrimaryMainFrame()) {
    ReportSize("FrameSizeChanged");
  }
}

void ElectronPage::PrimaryPageChanged(content::Page& page) {
  ReportSize("PrimaryPageChanged");
  ReportState();
}

void ElectronPage::DidFinishLoad(content::RenderFrameHost* frame,
                                 const GURL& url) {
  if (frame->IsInPrimaryMainFrame()) {
    // The app hears the main frame's load as window_loaded.
    ReportSize("DidFinishLoad");
  } else if (frame->GetParent() != nullptr && frame->IsActive()) {
    calls_.frame_loaded.Run(FrameOf(*frame));
  }
}

void ElectronPage::NavigationEntryCommitted(
    const content::LoadCommittedDetails& details) {
  ReportState();
}

void ElectronPage::NavigationListPruned(
    const content::PrunedDetails& pruned_details) {
  ReportState();
}

void ElectronPage::NavigationEntriesDeleted() {
  ReportState();
}

void ElectronPage::NavigationEntryChanged(
    const content::EntryChangedDetails& change_details) {
  ReportState();
}

void ElectronPage::DidStartLoading() {
  ReportState();
}

void ElectronPage::DidStopLoading() {
  ReportState();
}

void ElectronPage::OnWebContentsFocused(
    content::RenderWidgetHost* render_widget_host) {
  focused_ = true;
  // An agent's focus is beside the user's, as for a desk's tab.
  if (web_contents()->ContainsOrIsFocusedWebContents()) {
    DomicileWindowController::FocusLeft();
  }
  NoteFocusedFrame();
  ReportState();
}

void ElectronPage::OnFocusChangedInPage(
    const content::FocusedNodeDetails& details) {
  NoteFocusedFrame();
}

void ElectronPage::NoteFocusedFrame() {
  if (content::RenderFrameHost* focused = web_contents()->GetFocusedFrame()) {
    last_focused_ = focused->GetWeakDocumentPtr();
  }
}

void ElectronPage::OnWebContentsLostFocus(
    content::RenderWidgetHost* render_widget_host) {
  focused_ = false;
  ReportState();
}

void ElectronPage::PrimaryMainFrameRenderProcessGone(
    base::TerminationStatus status) {
  LOG(WARNING) << "domicile: an Electron page's process ended ("
               << WebViewRenderProcessName(RenderProcessOf(status))
               << ", exit code " << web_contents()->GetCrashedErrorCode()
               << ") at " << web_contents()->GetLastCommittedURL().host();
  ReportState();
}

void ElectronPage::ReportState() {
  content::WebContents& contents = *web_contents();
  content::NavigationController& controller = contents.GetController();
  ElectronPageState state;
  for (int i = 0; i < controller.GetEntryCount(); ++i) {
    const content::NavigationEntry* entry = controller.GetEntryAtIndex(i);
    state.entries.push_back({.url = entry->GetURL().spec(),
                             .title = base::UTF16ToUTF8(entry->GetTitle())});
  }
  // -1 before the first commit, when the history has no entries.
  state.index = std::max(controller.GetCurrentEntryIndex(), 0);
  state.loading = contents.IsLoading();
  state.focused = focused_;
  content::RenderFrameHost* main_frame = contents.GetPrimaryMainFrame();
  content::RenderProcessHost* process = main_frame->GetProcess();
  state.pid = process->GetProcess().IsValid() ? process->GetProcess().Pid() : 0;
  const mojom::WebViewRenderProcess ended =
      RenderProcessOf(contents.GetCrashedStatus());
  if (ended != mojom::WebViewRenderProcess::kRunning) {
    state.gone =
        ElectronPageState::Gone{.reason = WebViewRenderProcessName(ended),
                                .exit_code = contents.GetCrashedErrorCode()};
  }
  state.process_id = process->GetDeprecatedID();
  state.routing_id = main_frame->GetRoutingID();
  state.frame_token = main_frame->GetFrameToken().ToString();
  state.waiting = contents.IsWaitingForResponse();
  if (state != state_) {
    state_ = state;
    calls_.state.Run(std::move(state));
  }
}

void ElectronPage::ReportSize(std::string_view heard) {
  content::RenderWidgetHostView* view =
      web_contents()->GetRenderWidgetHostView();
  const gfx::Size size = view ? view->GetViewBounds().size() : gfx::Size();
  // Guards read this line. engine-diagnostics.sh greps for the `domicile:`
  // prefix.
  LOG(INFO) << "domicile: an Electron page heard " << heard << ", at "
            << (view ? size.ToString() : std::string("no view"));
  // A view the app hasn't placed has no size yet: nothing to tell.
  if (view != nullptr) {
    SendSize(size);
  }
}

void ElectronPage::ResizedWithoutRenderer(const gfx::Size& size) {
  // The view's size can be newer: it comes over another pipe.
  if (web_contents()->GetRenderWidgetHostView() == nullptr && size != size_) {
    LOG(INFO) << "domicile: an Electron page without a renderer is at "
              << size.ToString();
    SendSize(size);
  }
}

void ElectronPage::SendSize(const gfx::Size& size) {
  if (!size.IsEmpty() && size != size_) {
    size_ = size;
    calls_.resized.Run(size.width(), size.height());
  }
}

void ElectronPage::ExecuteJavaScript(const std::string& code,
                                     bool user_gesture,
                                     ElectronPageAnswer done) {
  if (!frame_.is_bound()) {
    std::move(done).Run(
        base::unexpected("the page has no document to run it in yet"));
    return;
  }
  frame_->ExecuteJavaScript(code, user_gesture,
                            ScriptAnswer(std::move(done)));
}

void ElectronPage::ReadyToCommitNavigation(
    content::NavigationHandle* navigation) {
  if (navigation->IsSameDocument()) {
    return;
  }
  if (!navigation->IsInPrimaryMainFrame()) {
    if (runs_with_.preload_in_frames && InShownPage(*navigation)) {
      FrameReadyToCommit(*navigation);
    }
    return;
  }
  const bool replaces_a_page = frame_.is_bound() && HasPreload();
  frame_.reset();
  if (document_) {
    document_->Leave(
        base::BindOnce([](ElectronPage* page) { page->leaving_.reset(); },
                       // `leaving_` runs it, and is this page's.
                       base::Unretained(this)));
    leaving_ = std::move(document_);
  }
  // The document going takes its ports and listeners: the app forgets them
  // before the new one's can arrive. After it leaves, so its unanswered
  // invokes, which fail here, don't reject in it.
  if (replaces_a_page) {
    calls_.gone.Run();
  }
  // Associated with the frame's channel, as the commit is, so the preload
  // arrives first and the next Deliver or script after. Every document gets
  // one, for the app's scripts; only one the preload runs in hears IPC.
  BindFrame(*navigation->GetRenderFrameHost());
  content::RenderProcessHost* process =
      navigation->GetRenderFrameHost()->GetProcess();
  if (!node_.has_value() && IsNodeRenderer(*process)) {
    // A sandboxed page in a renderer without the sandbox: the engine's bug.
    LOG(ERROR) << "domicile: a sandboxed Electron page is about to commit "
                  "in renderer "
               << process->GetDeprecatedID()
               << ", which was started unsandboxed for Node.js; ending it.";
    process->Shutdown(content::RESULT_CODE_KILLED);
    return;
  }
  LOG(INFO) << "domicile: an Electron page commits in renderer "
            << process->GetDeprecatedID()
            << (node_.has_value() ? " (Node.js)" : " (sandboxed)");
  const ElectronBlinkFeatures& features = runs_with_.blink_features;
  if (!features.on.empty() || !features.off.empty()) {
    frame_->SetBlinkFeatures(features.on, features.off);
  }
  if (HasPreload() && !navigation->IsErrorPage()) {
    if (node_.has_value() && !IsNodeRenderer(*process)) {
      // Chromium put the page in a renderer started for another, sandboxed
      // and without Node: the engine's bug, and the page would run without
      // what it was written for. Loudly: IsSuitableHost keeps others' renderers
      // from a Node page, so this one should be its own.
      LOG(ERROR) << "domicile: an Electron page with Node.js is about to "
                    "commit in renderer "
                 << process->GetDeprecatedID()
                 << ", which was not started for Node; ending it.";
      process->Shutdown(content::RESULT_CODE_KILLED);
      return;
    }
    if (!session_) {
      // The app is gone, and its windows with it.
      return;
    }
    const ElectronHello& hello = session_->hello();
    document_ =
        std::make_unique<Document>(*this, *navigation->GetRenderFrameHost());
    frame_->Preload(preload_, context_isolation_, arguments_,
                    mojom::ElectronAppFacts::New(hello.electron_version,
                                                 hello.resources_path),
                    node_.has_value() ? ToMojom(*node_) : nullptr,
                    document_->Bind());
  }
}

void ElectronPage::FrameReadyToCommit(content::NavigationHandle& navigation) {
  // The protocol refuses a Node page's.
  CHECK(!node_.has_value());
  content::RenderFrameHost& frame = *navigation.GetRenderFrameHost();
  const ElectronFrame id = FrameOf(frame);
  // What the document going sends from here on would pass for the new one's.
  in_frames_.erase(id);
  if (!HasPreload() || navigation.IsErrorPage() || !session_ ||
      IsBrowsersOwn(navigation.GetURL())) {
    return;
  }
  for (content::RenderFrameHost* outer = frame.GetParent(); outer != nullptr;
       outer = outer->GetParent()) {
    if (IsBrowsersOwn(outer->GetLastCommittedURL())) {
      return;
    }
  }
  InFrame& made = in_frames_[id];
  // As the main frame's, it arrives before the commit.
  frame.GetRemoteAssociatedInterfaces()->GetInterface(&made.renderer);
  made.document = std::make_unique<Document>(*this, frame);
  const ElectronHello& hello = session_->hello();
  made.renderer->Preload(preload_, context_isolation_, arguments_,
                         mojom::ElectronAppFacts::New(hello.electron_version,
                                                      hello.resources_path),
                         /*node=*/nullptr, made.document->Bind());
  made.document->OnGone(
      base::BindOnce([](ElectronPage* page,
                        ElectronFrame gone) { page->in_frames_.erase(gone); },
                     // `in_frames_` runs it, and is this page's.
                     base::Unretained(this), id));
}

bool ElectronPage::ShowWebview(content::RenderFrameHost& frame,
                               const blink::LocalFrameToken& placeholder,
                               int window) {
  content::RenderFrameHost* element = content::RenderFrameHost::FromFrameToken(
      content::GlobalRenderFrameHostToken(frame.GetProcess()->GetID(),
                                          placeholder));
  if (element != nullptr && element->GetParent() != &frame) {
    mojo::ReportBadMessage(
        "ElectronFrameHost: a page shows a <webview>'s page in its own frame");
    return false;
  }
  // Removed as it asked, or a document that navigated away: a race.
  if (element == nullptr || !frame.IsInPrimaryMainFrame()) {
    LOG(WARNING) << "domicile: the frame of an Electron page's <webview> is "
                    "gone; it shows nothing.";
    return false;
  }
  // The renderer committed the frame's about:blank before it asked, on the
  // same channel.
  if (StageOf(/*frame_exists=*/true, element->GetLastCommittedURL()) !=
      PlaceholderStage::kReady) {
    LOG(ERROR) << "domicile: the frame of an Electron page's <webview> has no "
                  "page yet; it shows nothing.";
    return false;
  }
  const std::optional<std::string> id = calls_.webview_window.Run(window);
  content::WebContents* shown =
      id.has_value() ? BrowserWindowContents(*id) : nullptr;
  if (shown == nullptr) {
    // guard-electron-webview.sh greps for this.
    LOG(WARNING) << "domicile: an Electron page's <webview> named window "
                 << window
                 << ", which its app opened for no <webview> of that page's; "
                    "it shows nothing.";
    return false;
  }
  // Every Electron window's page has a guest.
  WebViewGuest* holder = WebViewGuest::FromWebContents(web_contents());
  WebViewGuest* guest = WebViewGuest::FromWebContents(shown);
  CHECK(holder && guest);
  return guest->AttachToPage(*holder, *element);
}

std::optional<base::ListValue> ElectronPage::ArgsFrom(
    const std::string& args_json) {
  std::optional<base::Value> args = JsonFrom(args_json);
  if (!args.has_value()) {
    return std::nullopt;
  } else if (!args->is_list()) {
    // The preload's bootstrap sends an array, always.
    mojo::ReportBadMessage("ElectronFrameHost: arguments not a JSON array");
    return std::nullopt;
  }
  return std::move(*args).TakeList();
}

void ElectronPage::Send(const std::string& channel,
                        const std::string& args_json,
                        const std::optional<ElectronFrame>& frame,
                        std::optional<ElectronLeavingPage> leaving) {
  std::optional<base::ListValue> args = ArgsFrom(args_json);
  if (args.has_value()) {
    calls_.sent.Run(channel, std::move(*args), frame, std::move(leaving));
  }
}

void ElectronPage::Invoke(const std::string& channel,
                          const std::string& args_json,
                          const std::optional<ElectronFrame>& frame,
                          std::optional<ElectronLeavingPage> leaving,
                          mojom::ElectronFrameHost::InvokeCallback callback) {
  std::optional<base::ListValue> args = ArgsFrom(args_json);
  if (!args.has_value()) {
    std::move(callback).Run(false, kUnreadable);
    return;
  }
  // An app that goes before it answers drops the answer; the page's promise
  // rejects instead of waiting forever.
  calls_.invoked.Run(channel, std::move(*args), frame, std::move(leaving),
                     Answering(mojo::WrapCallbackWithDefaultInvokeIfNotRun(
                         std::move(callback), false,
                         std::string("the app's main process is gone"))));
}

void ElectronPage::SendSync(
    const std::string& channel,
    const std::string& args_json,
    const std::optional<ElectronFrame>& frame,
    std::optional<ElectronLeavingPage> leaving,
    mojom::ElectronFrameHost::SendSyncCallback callback) {
  std::optional<base::ListValue> args = ArgsFrom(args_json);
  if (!args.has_value()) {
    std::move(callback).Run(false, kUnreadable);
    return;
  }
  // The page waits on this, so an app that goes must still answer it.
  calls_.sent_sync.Run(channel, std::move(*args), frame, std::move(leaving),
                       Answering(mojo::WrapCallbackWithDefaultInvokeIfNotRun(
                           std::move(callback), false,
                           std::string("the app's main process is gone"))));
}

void ElectronPage::Post(const std::string& channel,
                        const std::string& message_json,
                        const std::vector<std::string>& ports,
                        const std::optional<ElectronFrame>& frame,
                        std::optional<ElectronLeavingPage> leaving) {
  std::optional<base::Value> message = JsonFrom(message_json);
  if (!message.has_value()) {
    return;
  }
  for (const std::string& port : ports) {
    if (!IsPagePort(port)) {
      return;
    }
  }
  // A set, as the page chooses how many: comparing each pair could hold the
  // UI thread for minutes.
  if (base::flat_set<std::string_view>(ports.begin(), ports.end()).size() !=
      ports.size()) {
    mojo::ReportBadMessage("ElectronFrameHost: a port posted twice");
    return;
  }
  calls_.posted.Run(channel, std::move(*message), ports, frame,
                    std::move(leaving));
}

void ElectronPage::PostToPort(const std::string& port,
                              const std::string& data_json) {
  if (!IsPort(port)) {
    return;
  }
  std::optional<base::Value> data = JsonFrom(data_json);
  if (data.has_value()) {
    calls_.port_posted.Run(port, std::move(*data));
  }
}

void ElectronPage::PortClosed(const std::string& port) {
  if (IsPort(port)) {
    calls_.port_closed.Run(port);
  }
}

void ElectronPage::PreloadFailed(const std::string& name,
                                 const std::string& message,
                                 const std::string& stack) {
  calls_.reported.Run(
      ElectronPreloadError{.name = name, .message = message, .stack = stack});
}

std::optional<base::Value> ElectronPage::JsonFrom(const std::string& json) {
  std::optional<base::Value> value = ElectronPageJson(json);
  if (!value.has_value()) {
    // An honest page's may nest too deep, so its renderer stays.
    LOG(WARNING) << "domicile: an Electron page's message was dropped: "
                 << kUnreadable;
  }
  return value;
}

bool ElectronPage::IsPort(const std::string& port) {
  if (!IsElectronPortName(port)) {
    mojo::ReportBadMessage("ElectronFrameHost: not a port's name");
    return false;
  }
  return true;
}

bool ElectronPage::IsPagePort(const std::string& port) {
  if (!IsPort(port)) {
    return false;
  } else if (port[0] != 'r') {
    // The page posts the ports it made; the app's are the app's already.
    mojo::ReportBadMessage("ElectronFrameHost: posted the app's port");
    return false;
  }
  return true;
}

WEB_CONTENTS_USER_DATA_KEY_IMPL(ElectronPage);

}  // namespace domicile
