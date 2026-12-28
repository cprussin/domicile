// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_permissions.h"

#include <stdint.h>

#include <cstddef>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

#include "base/barrier_callback.h"
#include "base/check.h"
#include "base/functional/bind.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/notreached.h"
#include "base/task/sequenced_task_runner.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "chrome/browser/domicile/domicile_electron_page.h"
#include "chrome/browser/domicile/domicile_electron_socket.h"
#include "chrome/browser/domicile/domicile_electron_storage.h"
#include "chrome/browser/domicile/domicile_media_devices.h"
#include "chrome/browser/domicile/domicile_own_screen.h"
#include "chrome/browser/media/webrtc/media_capture_devices_dispatcher.h"
#include "chrome/browser/media/webrtc/media_stream_capture_indicator.h"
#include "chrome/browser/profiles/profile.h"
#include "components/domicile/browser/command_protocol.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_permissions.h"
#include "components/domicile/browser/electron_protocol.h"
#include "components/domicile/browser/screen_capture.h"
#include "components/domicile/browser/screen_grant.h"
#include "components/domicile/browser/site_permissions.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/browser/web_view_partition.h"
#include "components/domicile/common/electron_events.h"
#include "components/domicile/common/host_lines.h"
#include "components/domicile/common/web_view_names.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "components/permissions/permission_prompt.h"
#include "components/permissions/permission_request.h"
#include "components/permissions/permission_request_manager.h"
#include "components/permissions/permission_uma_constants.h"
#include "components/permissions/resolvers/permission_prompt_options.h"
#include "components/prefs/pref_service.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/child_process_security_policy.h"
#include "content/public/browser/media_stream_request.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/web_contents.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "third_party/blink/public/common/permissions/permission_utils.h"
#include "third_party/blink/public/mojom/mediastream/media_stream.mojom.h"
#include "third_party/blink/public/mojom/permissions/permission_status.mojom.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

using blink::mojom::PermissionStatus;

// The user's answer on Domicile's own screen, as a shell would give it.
std::optional<mojom::WebViewPermissionAnswer> AnswerFor(
    std::optional<bool> allowed) {
  if (!allowed.has_value()) {
    return std::nullopt;
  }
  return *allowed ? mojom::WebViewPermissionAnswer::kAllow
                  : mojom::WebViewPermissionAnswer::kDeny;
}

base::ListValue NamesOf(
    const std::vector<mojom::WebViewPermission>& permissions) {
  base::ListValue names;
  for (const mojom::WebViewPermission permission : permissions) {
    names.Append(WebViewPermissionName(permission));
  }
  return names;
}

// A prompt the shell answers, or Domicile's own screen when the shell may not.
// Lives while PermissionRequestManager shows it.
//
// Every answer is acted on in a later task. Acting deletes this prompt, and an
// answer can arrive while the manager is still making it: a closed pipe
// answers as soon as it is asked.
class ShellPermissionPrompt : public permissions::PermissionPrompt {
 public:
  // Asks `guest` for `permissions`, or, given nothing, ignores the request
  // without asking.
  ShellPermissionPrompt(
      WebViewGuest& guest,
      Delegate& delegate,
      std::optional<std::vector<mojom::WebViewPermission>> permissions)
      : guest_(guest.GetWeakPtr()), delegate_(&delegate) {
    if (!permissions.has_value()) {
      LOG(WARNING) << "domicile: a <webview>'s page asked for a permission "
                      "the shell is not asked about; it is ignored.";
      Answered(std::nullopt);
      return;
    }
    if (!guest.ShellMay(wire::Permission::kAppRequests)) {
      own_question_ = AskForSite(
          delegate.GetRequestingOrigin().spec(), NamesOf(*permissions),
          base::BindOnce(&AnswerFor)
              .Then(base::BindOnce(&ShellPermissionPrompt::Answered,
                                   weak_factory_.GetWeakPtr())));
      return;
    }
    asking_ = true;
    guest.AskPermission(delegate.GetRequestingOrigin(),
                        std::move(*permissions),
                        base::BindOnce(&ShellPermissionPrompt::Answered,
                                       weak_factory_.GetWeakPtr()));
  }

  ShellPermissionPrompt(const ShellPermissionPrompt&) = delete;
  ShellPermissionPrompt& operator=(const ShellPermissionPrompt&) = delete;

  // The manager drops a prompt for a navigation, a hidden tab or a decision.
  // Only the first two leave the shell or the screen holding a request.
  ~ShellPermissionPrompt() override {
    if (own_question_.has_value()) {
      StopAskingForSite(*own_question_);
    }
    if (asking_ && guest_) {
      guest_->WithdrawPermissionRequest();
    }
  }

  // permissions::PermissionPrompt:
  bool UpdateAnchor() override { return true; }
  // Hidden with the guest, and asked again when it shows: a window on another
  // workspace waits for the user to see it.
  TabSwitchingBehavior GetTabSwitchingBehavior() override {
    return kDestroyPromptButKeepRequestPending;
  }
  permissions::PermissionPromptDisposition GetPromptDisposition()
      const override {
    return permissions::PermissionPromptDisposition::ANCHORED_BUBBLE;
  }
  bool IsAskPrompt() const override { return true; }
  std::optional<gfx::Rect> GetViewBoundsInScreen() const override {
    return std::nullopt;
  }
  std::vector<permissions::ElementAnchoredBubbleVariant> GetPromptVariants()
      const override {
    return {};
  }
  std::optional<permissions::feature_params::PermissionElementPromptPosition>
  GetPromptPosition() const override {
    return std::nullopt;
  }

 private:
  void Answered(std::optional<mojom::WebViewPermissionAnswer> answer) {
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&ShellPermissionPrompt::Decide,
                                  weak_factory_.GetWeakPtr(), answer));
  }

  // Deletes this prompt.
  void Decide(std::optional<mojom::WebViewPermissionAnswer> answer) {
    asking_ = false;
    const PromptOptions options = std::monostate();
    if (!answer.has_value()) {
      delegate_->Ignore(options);
      return;
    }
    switch (*answer) {
      case mojom::WebViewPermissionAnswer::kAllow:
        delegate_->Accept(options);
        return;
      case mojom::WebViewPermissionAnswer::kDeny:
        delegate_->Deny(options);
        return;
      case mojom::WebViewPermissionAnswer::kDismiss:
        delegate_->Dismiss(options);
        return;
    }
  }

  const base::WeakPtr<WebViewGuest> guest_;
  // Owns this prompt.
  const raw_ptr<Delegate> delegate_;
  // Whether the shell holds the request.
  bool asking_ = false;
  // The question on Domicile's own screen, if it was asked there.
  std::optional<uint32_t> own_question_;
  base::WeakPtrFactory<ShellPermissionPrompt> weak_factory_{this};
};

// The kinds `delegate`'s requests ask for, or nothing if any has no kind.
std::optional<std::vector<mojom::WebViewPermission>> PermissionsAsked(
    const permissions::PermissionPrompt::Delegate& delegate) {
  std::vector<mojom::WebViewPermission> asked;
  for (const std::unique_ptr<permissions::PermissionRequest>& request :
       delegate.Requests()) {
    const std::optional<mojom::WebViewPermission> permission =
        PermissionForRequest(request->request_type());
    if (!permission.has_value()) {
      return std::nullopt;
    }
    asked.push_back(*permission);
  }
  return asked;
}

std::unique_ptr<permissions::PermissionPrompt> MakePrompt(
    content::WebContents* contents,
    permissions::PermissionPrompt::Delegate* delegate) {
  // AttachPermissionPrompts gives a manager only to guests.
  WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  CHECK(guest);
  // An Electron app's page comes here only for what Electron has no name for,
  // as several downloads at once: patch 0465 asks its app the rest.
  return std::make_unique<ShellPermissionPrompt>(*guest, *delegate,
                                                 PermissionsAsked(*delegate));
}

// Whether `contents` is an Electron window's page and its app still runs.
bool IsElectronPage(content::WebContents* contents) {
  return ElectronPage::SessionOf(*contents) != nullptr;
}

// Whether `contents` is an Electron app's page. It may outlive its app briefly,
// and then is granted nothing.
bool IsAppPage(content::WebContents* contents) {
  return ElectronPage::FromWebContents(contents) != nullptr;
}

// Patch 0465's request: `types` by `frame`, an app's page. The app is asked
// about each on its own, as in Electron.
void AskAppFor(const std::vector<blink::PermissionType>& types,
               content::RenderFrameHost& frame,
               base::OnceCallback<void(const std::vector<bool>&)> answered) {
  using Answer = std::pair<size_t, bool>;
  const auto each = base::BarrierCallback<Answer>(
      types.size(),
      base::BindOnce(
          [](base::OnceCallback<void(const std::vector<bool>&)> answered,
             std::vector<Answer> answers) {
            std::vector<bool> granted(answers.size());
            for (const auto& [index, allowed] : answers) {
              granted[index] = allowed;
            }
            std::move(answered).Run(granted);
          },
          std::move(answered)));
  const int process = frame.GetProcess()->GetDeprecatedID();
  for (size_t i = 0; i < types.size(); ++i) {
    AskElectronApp(
        frame, {.permission = std::string(ElectronPermissionName(types[i]))},
        base::BindOnce(
            [](base::RepeatingCallback<void(Answer)> each, size_t index,
               bool sysex, int process, bool granted) {
              if (granted && sysex) {
                content::ChildProcessSecurityPolicy::GetInstance()
                    ->GrantSendMidiSysExMessage(process);
              }
              each.Run({index, granted});
            },
            each, i, types[i] == blink::PermissionType::MIDI_SYSEX, process));
  }
}

// What `session`'s app says of the check `name` by `requesting`, in a page of
// `embedding` in desk window `window`: granted without a check handler, as in
// Electron, and nothing once the app went. "Ask" stands for what the handler
// hasn't answered yet, or can't be asked: never the profile's settings, which
// are the user's own browser windows'.
PermissionStatus CheckedBySession(const base::WeakPtr<ElectronSession>& session,
                                  const std::optional<std::string>& window,
                                  std::optional<std::string_view> name,
                                  const url::Origin& requesting,
                                  const url::Origin& embedding) {
  if (!session) {
    return PermissionStatus::DENIED;
  } else if (!session->HandlesPermissionChecks()) {
    return PermissionStatus::GRANTED;
  } else if (!name.has_value() || requesting.opaque() || embedding.opaque()) {
    return PermissionStatus::ASK;
  }
  const std::optional<bool> granted = session->CheckPermission(
      window, *name, requesting.Serialize(), embedding.Serialize());
  if (!granted.has_value()) {
    return PermissionStatus::ASK;
  }
  return *granted ? PermissionStatus::GRANTED : PermissionStatus::DENIED;
}

// The same for `frame`, or nothing, for Chrome to answer, when it is in no
// Electron app's page.
std::optional<PermissionStatus> CheckedByApp(
    content::RenderFrameHost& frame,
    std::optional<std::string_view> name,
    const url::Origin& requesting) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(&frame);
  if (!IsAppPage(contents)) {
    return std::nullopt;
  }
  const WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  // Electron refuses a fenced frame before it asks.
  if (!guest || frame.IsNestedWithinFencedFrame()) {
    return PermissionStatus::DENIED;
  }
  return CheckedBySession(ElectronPage::SessionOf(*contents),
                          guest->window_id(), name, requesting,
                          frame.GetMainFrame()->GetLastCommittedOrigin());
}

// Patch 0416's check: `type`, checked by `frame` for `requesting_origin`
// (the frame's own, or the origin a storage access query names), as the app
// answers it.
std::optional<PermissionStatus> CheckedByAppFor(blink::PermissionType type,
                                                content::RenderFrameHost& frame,
                                                const GURL& requesting_origin) {
  // Electron has no Local Network Access checks. A WebSocket and a frame's
  // navigation ask here; see ElectronPage::OverrideURLLoaderFactoryParams for
  // the rest.
  if ((type == blink::PermissionType::LOCAL_NETWORK ||
       type == blink::PermissionType::LOOPBACK_NETWORK) &&
      IsElectronPage(content::WebContents::FromRenderFrameHost(&frame))) {
    return PermissionStatus::GRANTED;
  }
  return CheckedByApp(frame, ElectronPermissionCheckName(type),
                      url::Origin::Create(requesting_origin));
}

// Patch 0469's check: `type`, checked by a worker of `origin` in `process`,
// when its storage is an Electron app's.
std::optional<PermissionStatus> CheckedByAppForWorker(
    blink::PermissionType type,
    content::RenderProcessHost& process,
    const GURL& origin) {
  const std::optional<WebViewPartition> partition =
      ElectronPartitionOf(*process.GetStoragePartition());
  if (!partition) {
    return std::nullopt;
  }
  const url::Origin worker = url::Origin::Create(origin);
  return CheckedBySession(
      ElectronSessionIn(*partition, &ElectronSession::HandlesPermissionChecks),
      /*window=*/std::nullopt, ElectronPermissionCheckName(type), worker,
      worker);
}

// Gives `request`'s page the camera and microphone it asked for, once its app
// `granted` them. Chrome's own controller would ask for each again.
void GiveDevices(base::WeakPtr<content::WebContents> contents,
                 const content::MediaStreamRequest& request,
                 content::MediaResponseCallback callback,
                 bool granted) {
  if (!granted || !contents) {
    std::move(callback).Run(
        blink::mojom::StreamDevicesSet(),
        blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED,
        /*ui=*/nullptr);
    return;
  }
  MediaCaptureDevicesDispatcher* dispatcher =
      MediaCaptureDevicesDispatcher::GetInstance();
  content::BrowserContext* context = contents->GetBrowserContext();
  const bool microphone =
      request.audio_type == blink::mojom::MediaStreamType::DEVICE_AUDIO_CAPTURE;
  const bool camera =
      request.video_type == blink::mojom::MediaStreamType::DEVICE_VIDEO_CAPTURE;
  blink::mojom::StreamDevices devices;
  if (microphone) {
    devices.audio_device = dispatcher->GetPreferredAudioDeviceForBrowserContext(
        context, request.requested_audio_device_ids);
  }
  if (camera) {
    devices.video_device = dispatcher->GetPreferredVideoDeviceForBrowserContext(
        context, request.requested_video_device_ids);
  }
  if ((microphone && !devices.audio_device.has_value()) ||
      (camera && !devices.video_device.has_value())) {
    std::move(callback).Run(blink::mojom::StreamDevicesSet(),
                            blink::mojom::MediaStreamRequestResult::NO_HARDWARE,
                            /*ui=*/nullptr);
    return;
  }
  // What tells the desk that a camera or microphone is in use.
  std::unique_ptr<content::MediaStreamUI> ui =
      dispatcher->GetMediaStreamCaptureIndicator()->RegisterMediaStream(
          contents.get(), devices);
  blink::mojom::StreamDevicesSet given;
  given.stream_devices.push_back(devices.Clone());
  std::move(callback).Run(given, blink::mojom::MediaStreamRequestResult::OK,
                          std::move(ui));
}

class ChromeMediaAccess : public MediaAccess {
 public:
  using ScreenAnswered = base::OnceCallback<void(
      base::expected<ScreenGrant, blink::mojom::MediaStreamRequestResult>)>;

  // No extension: a guest's page is a site, and an extension popup's
  // microphone goes through the prompt like any other page's.
  void Request(content::WebContents& contents,
               const content::MediaStreamRequest& request,
               content::MediaResponseCallback callback) override {
    // An Electron app's page asks its app, once for both, as in Electron.
    if (IsAppPage(&contents)) {
      content::RenderFrameHost* frame = content::RenderFrameHost::FromID(
          request.render_process_id, request.render_frame_id);
      auto give = base::BindOnce(&GiveDevices, contents.GetWeakPtr(), request,
                                 std::move(callback));
      if (!frame) {
        std::move(give).Run(false);
        return;
      }
      ElectronPermissionDetails details{
          .permission = "media", .security_origin = request.security_origin};
      if (request.audio_type ==
          blink::mojom::MediaStreamType::DEVICE_AUDIO_CAPTURE) {
        details.media_types.push_back("audio");
      }
      if (request.video_type ==
          blink::mojom::MediaStreamType::DEVICE_VIDEO_CAPTURE) {
        details.media_types.push_back("video");
      }
      AskElectronApp(*frame, std::move(details), std::move(give));
      return;
    }
    MediaCaptureDevicesDispatcher::GetInstance()->ProcessMediaAccessRequest(
        &contents, request, std::move(callback), /*extension=*/nullptr);
  }

  bool Check(content::RenderFrameHost& frame,
             const url::Origin& origin,
             blink::mojom::MediaStreamType type) override {
    // An Electron app's check handler answers its pages, as for other
    // checks.
    if (const std::optional<PermissionStatus> status = CheckedByApp(
            frame,
            type == blink::mojom::MediaStreamType::DEVICE_AUDIO_CAPTURE
                ? "media:audio"
                : "media:video",
            origin)) {
      return *status == PermissionStatus::GRANTED;
    }
    return MediaCaptureDevicesDispatcher::GetInstance()
        ->CheckMediaAccessPermission(&frame, origin, type);
  }

  void MayCaptureScreen(content::WebContents& contents,
                        const content::MediaStreamRequest& request,
                        ScreenAnswered answered) override {
    const base::WeakPtr<ElectronSession> session =
        ElectronPage::SessionOf(contents);
    WebViewGuest* guest = WebViewGuest::FromWebContents(&contents);
    if (!session && IsAppPage(&contents)) {
      std::move(answered).Run(base::unexpected(
          blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED));
      return;
    }
    if (!session || !guest) {
      std::move(answered).Run(ScreenGrant());
      return;
    }
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(
        request.render_process_id, request.render_frame_id);
    if (!frame) {
      std::move(answered).Run(base::unexpected(
          blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED));
      return;
    }
    // As Electron names it: "media" with no kinds.
    AskElectronApp(
        *frame,
        {.permission = "media", .security_origin = request.security_origin},
        base::BindOnce(&WhatToShare, session, guest->window_id(), request,
                       std::move(answered)));
  }

  void WhenDevicesListed(base::OnceClosure listed) override {
    WhenMediaDevicesListed(std::move(listed));
  }

  mojom::WebViewMediaDevicesPtr ListDevices(
      content::BrowserContext& context) override {
    const MediaDeviceList list = RankedMediaDevices(PrefsOf(context));
    return mojom::WebViewMediaDevices::New(Mojom(list.cameras),
                                           Mojom(list.microphones));
  }

  base::expected<void, std::string> PreferDevice(
      content::BrowserContext& context,
      mojom::WebViewMediaDeviceKind kind,
      const std::string& id) override {
    return PreferMediaDevice(PrefsOf(context), KindOf(kind), id);
  }

 private:
  // Once desk window `window`'s page is `allowed` to capture, asks its app
  // what a getDisplayMedia() shares, if the app has a handler for it.
  static void WhatToShare(base::WeakPtr<ElectronSession> session,
                          const std::string& window,
                          const content::MediaStreamRequest& request,
                          ScreenAnswered answered,
                          bool allowed) {
    if (!allowed || !session) {
      std::move(answered).Run(base::unexpected(
          blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED));
      return;
    }
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(
        request.render_process_id, request.render_frame_id);
    if (!frame) {
      // The page left while the app decided.
      std::move(answered).Run(base::unexpected(
          blink::mojom::MediaStreamRequestResult::PERMISSION_DENIED));
      return;
    }
    if (!IsDisplayCapture(request.video_type)) {
      std::move(answered).Run(ScreenGrant());
      return;
    }
    // As in Electron, a getDisplayMedia() with no handler shares nothing.
    if (!session->HandlesDisplayMedia()) {
      std::move(answered).Run(base::unexpected(
          blink::mojom::MediaStreamRequestResult::NOT_SUPPORTED));
      return;
    }
    electron_wire::EventDisplayMediaRequest ask;
    ask.audio = WantsScreenSound(request.audio_type);
    ask.frame = {.process = request.render_process_id,
                 .routing = request.render_frame_id};
    ask.main_frame = frame->IsInPrimaryMainFrame();
    ask.security_origin = request.url_origin.GetURL().spec();
    ask.user_gesture = request.user_gesture;
    ask.video = true;
    session->AskDisplayMedia(
        window, std::move(ask),
        base::BindOnce(
            [](ScreenAnswered answered, std::optional<ScreenGrant> grant) {
              if (grant.has_value()) {
                std::move(answered).Run(*std::move(grant));
              } else {
                std::move(answered).Run(
                    base::unexpected(blink::mojom::MediaStreamRequestResult::
                                         INVALID_DISPLAY_CAPTURE_CONSTRAINTS));
              }
            },
            std::move(answered)));
  }

  // The original profile's prefs, so a private window's choice is the
  // profile's, as Chrome's settings are.
  static PrefService& PrefsOf(content::BrowserContext& context) {
    return *Profile::FromBrowserContext(&context)
                ->GetOriginalProfile()
                ->GetPrefs();
  }

  static std::vector<mojom::WebViewMediaDevicePtr> Mojom(
      const std::vector<MediaDevice>& devices) {
    std::vector<mojom::WebViewMediaDevicePtr> listed;
    for (const MediaDevice& device : devices) {
      listed.push_back(mojom::WebViewMediaDevice::New(device.id, device.name));
    }
    return listed;
  }

  static MediaDeviceKind KindOf(mojom::WebViewMediaDeviceKind kind) {
    switch (kind) {
      case mojom::WebViewMediaDeviceKind::kCamera:
        return MediaDeviceKind::kCamera;
      case mojom::WebViewMediaDeviceKind::kMicrophone:
        return MediaDeviceKind::kMicrophone;
    }
    NOTREACHED();
  }
};

}  // namespace

void AskElectronApp(content::RenderFrameHost& frame,
                    ElectronPermissionDetails details,
                    base::OnceCallback<void(bool granted)> answered) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(&frame);
  const WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  const base::WeakPtr<ElectronSession> session =
      ElectronPage::SessionOf(*contents);
  // Electron refuses a fenced frame before it asks.
  if (!guest || !session || frame.IsNestedWithinFencedFrame()) {
    std::move(answered).Run(false);
    return;
  }
  if (!session->HandlesPermissions()) {
    std::move(answered).Run(true);
    return;
  }
  details.requesting_url = frame.GetLastCommittedURL();
  details.main_frame = frame.GetParent() == nullptr;
  // The app drops a question whose window closed.
  session->AskPermission(
      guest->window_id(), std::move(details),
      mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(answered), false));
}

void AttachPermissionPrompts(content::WebContents& guest) {
  permissions::PermissionRequestManager::CreateForWebContents(&guest);
  permissions::PermissionRequestManager* manager =
      permissions::PermissionRequestManager::FromWebContents(&guest);
  // Patch 0103 adds the setter.
  manager->set_view_factory(base::BindRepeating(&MakePrompt));
  // Patch 0400 adds this one. `guest` owns the manager, so outlives it.
  manager->set_may_notify(
      base::BindRepeating(&IsElectronPage, base::Unretained(&guest)));
  // And patch 0416 this one.
  manager->set_app_check(base::BindRepeating(&CheckedByAppFor));
  // Patch 0465, this one.
  manager->set_app_requests(
      {.is_app_page = base::BindRepeating(&IsAppPage, base::Unretained(&guest)),
       .ask = base::BindRepeating(&AskAppFor)});
  // And patch 0469, this one, for workers, which have no page.
  permissions::PermissionRequestManager::set_app_worker_check(
      &CheckedByAppForWorker);
}

void UseChromeForGuestMedia() {
  static base::NoDestructor<ChromeMediaAccess> access;
  WebViewGuest::SetMediaAccess(access.get());
  HearMediaDeviceLists();
}

}  // namespace domicile
