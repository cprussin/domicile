// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "chrome/browser/domicile/domicile_device_chooser.h"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <iterator>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <variant>
#include <vector>

#include "base/barrier_closure.h"
#include "base/functional/bind.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/logging.h"
#include "base/memory/weak_ptr.h"
#include "base/notreached.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "chrome/browser/domicile/domicile_electron_page.h"
#include "chrome/browser/hid/hid_chooser_context.h"
#include "chrome/browser/ui/dialogs/browser_dialogs.h"
#include "components/domicile/browser/device_choices.h"
#include "components/domicile/browser/electron_app.h"
#include "components/domicile/browser/electron_devices.h"
#include "components/domicile/browser/web_view_guest.h"
#include "components/domicile/common/electron_events.h"
#include "components/domicile/common/electron_lines.h"
#include "components/domicile/mojom/web_view_guest.mojom.h"
#include "components/permissions/chooser_controller.h"
#include "content/public/browser/global_routing_id.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_user_data.h"
#include "mojo/public/cpp/bindings/message.h"
#include "services/device/public/mojom/hid.mojom.h"
#include "services/device/public/mojom/serial.mojom.h"
#include "services/device/public/mojom/usb_device.mojom.h"
#include "third_party/abseil-cpp/absl/functional/overload.h"
#include "url/gurl.h"
#include "url/origin.h"
#include "url/scheme_host_port.h"

namespace domicile {
namespace {

constexpr char kNotAnAnswer[] =
    "domicile: a <webview> answered a device request with devices it was not "
    "offered.";

// `device`, as an app is told of it.
electron_wire::Devices Describe(permissions::AppDevice device) {
  return std::visit(
      absl::Overload{
          [](const device::mojom::HidDeviceInfo* info) {
            return electron_wire::Devices{
                .hid = {{DescribeHidDevice(
                    *info, base::UTF16ToUTF8(
                               HidChooserContext::DisplayNameFromDeviceInfo(
                                   *info)))}}};
          },
          [](const device::mojom::SerialPortInfo* info) {
            return electron_wire::Devices{
                .serial = {{DescribeSerialPort(*info)}}};
          },
          [](const device::mojom::UsbDeviceInfo* info) {
            return electron_wire::Devices{.usb = {{DescribeUsbDevice(*info)}}};
          }},
      device);
}

ElectronDeviceKey KeyOf(permissions::AppDevice device) {
  return std::visit([](const auto* info) { return domicile::KeyOf(*info); },
                    device);
}

// The device option `index` of `controller` is, as an app is told of it: one,
// or none when it has just gone.
electron_wire::Devices Describe(
    const permissions::ChooserController& controller,
    size_t index) {
  switch (controller.GetDeviceKind()) {
    case permissions::ChooserController::DeviceKind::kHid:
      // Its first interface stands for it, as in Electron.
      return Describe(controller.GetHidDevice(index).front());
    case permissions::ChooserController::DeviceKind::kSerial:
      return Describe(controller.GetSerialPort(index));
    case permissions::ChooserController::DeviceKind::kUsb:
      if (const device::mojom::UsbDeviceInfo* info =
              controller.GetUsbDevice(index)) {
        return Describe(info);
      }
      return {.usb = std::vector<electron_wire::UsbDevice>()};
    case permissions::ChooserController::DeviceKind::kOther:
      NOTREACHED();
  }
}

// The id of the one device `devices` is, or none when it had just gone.
std::optional<std::string> IdOf(const electron_wire::Devices& devices) {
  std::optional<std::string> id;
  const auto read = [&id](const auto& list) {
    if (list.has_value() && !list->empty()) {
      id = list->front().id;
    }
  };
  read(devices.hid);
  read(devices.serial);
  read(devices.usb);
  return id;
}

// The one of `devices` that `id` names, or their end.
std::vector<electron_wire::Devices>::const_iterator Find(
    const std::vector<electron_wire::Devices>& devices,
    const std::optional<std::string>& id) {
  return id.has_value() ? std::ranges::find(devices, id, &IdOf) : devices.end();
}

// Who the app is told asks for a device of `controller`'s kind, when `frame`
// does: Electron names the page for a HID or USB device, and the frame for a
// serial port.
url::Origin SecurityOrigin(const permissions::ChooserController& controller,
                           content::RenderFrameHost& frame) {
  return controller.GetDeviceKind() ==
                 permissions::ChooserController::DeviceKind::kSerial
             ? frame.GetLastCommittedOrigin()
             : frame.GetMainFrame()->GetLastCommittedOrigin();
}

// A chooser for one guest: the shell or Domicile's own screen draws it, or, on
// an Electron app's page, the app picks. Owned by the guest's WebContents, so a
// guest has at most one; it deletes itself when the chooser ends.
//
// Every answer is acted on in a later task. Acting deletes the controller, and
// an answer can arrive while the controller is still making this chooser: a
// closed pipe answers as soon as it is asked.
class DeviceChooser : public content::WebContentsUserData<DeviceChooser>,
                      public permissions::ChooserController::View {
 public:
  DeviceChooser(const DeviceChooser&) = delete;
  DeviceChooser& operator=(const DeviceChooser&) = delete;

  ~DeviceChooser() override {
    // Null once Release has handed the controller back.
    if (controller_) {
      controller_->set_view(nullptr);
    }
  }

  // Asks the page's app, once the devices are listed, or the user. Returns the
  // closure Chrome closes the chooser with.
  base::OnceClosure Ask() {
    if (controller_->GetDeviceKind() !=
        permissions::ChooserController::DeviceKind::kOther) {
      // An app's page outlives its app briefly, and still isn't the shell's.
      for_app_ = ElectronPage::FromWebContents(&GetWebContents()) != nullptr;
      app_ = ElectronPage::SessionOf(GetWebContents());
    }
    if (!for_app_) {
      AskUser();
    }
    return base::BindOnce(&DeviceChooser::Withdraw, weak_factory_.GetWeakPtr());
  }

  // Asks the user, and offers them the devices if they are listed.
  void AskUser() {
    guest_->AskForDevice(
        GetWebContents()
            .GetPrimaryMainFrame()
            ->GetLastCommittedOrigin()
            .GetTupleOrPrecursorTupleIfOpaque()
            .GetURL(),
        base::UTF16ToUTF8(controller_->GetTitle()),
        controller_->AllowMultipleSelection(),
        base::BindOnce(&DeviceChooser::Answered, weak_factory_.GetWeakPtr()));
    Offer();
  }

  // Ends the chooser unanswered and says so. Deletes this.
  void Withdraw() {
    // Gone only while its WebContents is destroyed, which destroys the page
    // waiting on this chooser too.
    if (guest_ && !for_app_) {
      guest_->WithdrawDeviceRequest();
    }
    Release()->Close();
  }

  // permissions::ChooserController::View:
  void OnOptionsInitialized() override { Relist(); }
  void OnOptionAdded(size_t index) override {
    choices_.Added(index);
    if (asked_app_) {
      devices_.insert(devices_.begin() + index, Describe(*controller_, index));
      TellApp(/*added=*/true, devices_[index]);
    }
    Offer();
  }
  void OnOptionRemoved(size_t index) override {
    choices_.Removed(index);
    if (asked_app_) {
      TellApp(/*added=*/false, devices_[index]);
      devices_.erase(devices_.begin() + index);
    }
    Offer();
  }
  void OnOptionUpdated(size_t index) override {
    if (asked_app_) {
      devices_[index] = Describe(*controller_, index);
    }
    Offer();
  }
  // A Bluetooth adapter turning off or losing permission clears the devices
  // without OnOptionRemoved, and Web Serial's wireless ports report it in
  // place of OnOptionsInitialized. Either way the list is read afresh.
  void OnAdapterEnabledChanged(bool enabled) override { Relist(); }
  void OnAdapterAuthorizationChanged(bool authorized) override { Relist(); }
  // Web Bluetooth lists nothing first when its adapter is on: this is its only
  // word that the scan began. No rescan is offered.
  void OnRefreshStateChanged(bool refreshing) override {
    if (!listed_) {
      Relist();
    }
  }

 private:
  friend class content::WebContentsUserData<DeviceChooser>;

  DeviceChooser(content::WebContents* contents,
                WebViewGuest& guest,
                content::RenderFrameHost& owner,
                std::unique_ptr<permissions::ChooserController> controller)
      : content::WebContentsUserData<DeviceChooser>(*contents),
        guest_(guest.GetWeakPtr()),
        frame_(owner.GetGlobalId()),
        wire_frame_{.process = owner.GetProcess()->GetDeprecatedID(),
                    .routing = owner.GetRoutingID()},
        origin_(owner.GetLastCommittedOrigin()),
        security_origin_(SecurityOrigin(*controller, owner)),
        controller_(std::move(controller)) {
    controller_->set_view(this);
  }

  // Reads every device afresh, as listed.
  void Relist() {
    listed_ = true;
    choices_.Listed(controller_->NumOptions());
    if (for_app_) {
      ListForApp();
    }
    Offer();
  }

  // Asks the app which of the devices to give, or, asked already, tells it
  // which came and went.
  void ListForApp() {
    const std::vector<electron_wire::Devices> before =
        std::exchange(devices_, {});
    electron_wire::EventDeviceRequest request;
    // The kind's list is there even when it is empty.
    switch (controller_->GetDeviceKind()) {
      case permissions::ChooserController::DeviceKind::kHid:
        request.devices.hid.emplace();
        break;
      case permissions::ChooserController::DeviceKind::kSerial:
        request.devices.serial.emplace();
        break;
      case permissions::ChooserController::DeviceKind::kUsb:
        request.devices.usb.emplace();
        break;
      case permissions::ChooserController::DeviceKind::kOther:
        NOTREACHED();
    }
    for (size_t i = 0; i < controller_->NumOptions(); ++i) {
      devices_.push_back(Describe(*controller_, i));
      const auto add = [](const auto& from, auto& to) {
        if (from.has_value()) {
          to->insert(to->end(), from->begin(), from->end());
        }
      };
      add(devices_.back().hid, request.devices.hid);
      add(devices_.back().serial, request.devices.serial);
      add(devices_.back().usb, request.devices.usb);
    }
    if (asked_app_) {
      TellAppOfAll(/*added=*/true, devices_, before);
      TellAppOfAll(/*added=*/false, before, devices_);
      return;
    }
    asked_app_ = true;
    if (!app_ || !guest_) {
      return;
    }
    request.frame = wire_frame_;
    request.main_frame = IsMainFrame();
    request.security_origin = security_origin_.GetURL().spec();
    app_->AskDevice(guest_->window_id(), std::move(request),
                    base::BindOnce(&DeviceChooser::AppAnswered,
                                   weak_factory_.GetWeakPtr()));
  }

  // Tells the app of each of `devices` that `others` lacks.
  void TellAppOfAll(bool added,
                    const std::vector<electron_wire::Devices>& devices,
                    const std::vector<electron_wire::Devices>& others) {
    for (const electron_wire::Devices& device : devices) {
      if (IdOf(device).has_value() &&
          Find(others, IdOf(device)) == others.end()) {
        TellApp(added, device);
      }
    }
  }

  void TellApp(bool added, const electron_wire::Devices& device) {
    if (app_ && guest_) {
      app_->TellDevice(guest_->window_id(), {.added = added,
                                             .devices = device,
                                             .frame = wire_frame_,
                                             .main_frame = IsMainFrame()});
    }
  }

  bool IsMainFrame() const {
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(frame_);
    return frame && frame->IsInPrimaryMainFrame();
  }

  void AppAnswered(std::optional<std::string> device) {
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE,
        base::BindOnce(&DeviceChooser::DecideForApp, weak_factory_.GetWeakPtr(),
                       std::move(device)));
  }

  // Gives the page the device the app picked, if any. Deletes this.
  void DecideForApp(const std::optional<std::string>& device) {
    const auto picked = Find(devices_, device);
    content::RenderFrameHost* frame = content::RenderFrameHost::FromID(frame_);
    const bool still_asks = frame && frame->IsActive() &&
                            frame->GetLastCommittedOrigin() == origin_;
    const bool given = app_ && still_asks && picked != devices_.end();
    LOG(INFO) << "domicile: an Electron app gave its page "
              << (given ? "a" : "no") << " device.";
    if (!given) {
      Release()->Cancel();
      return;
    }
    const size_t index = picked - devices_.begin();
    // The page may open what is picked, so that comes before its answer. It is
    // the frame's own, as in Electron, though a HID or USB device is then only
    // of use to one of the page's origin.
    for (const permissions::AppDevice given_device : PickedDevices(index)) {
      app_->device_picks().Give(origin_, KeyOf(given_device));
    }
    Release()->SelectForApp(index);
  }

  // The engine's devices for the one option `index` is: a HID device has one
  // for each of its interfaces.
  std::vector<permissions::AppDevice> PickedDevices(size_t index) const {
    std::vector<permissions::AppDevice> devices;
    for (const device::mojom::HidDeviceInfo* interface :
         controller_->GetHidDevice(index)) {
      devices.push_back(interface);
    }
    if (const auto* port = controller_->GetSerialPort(index)) {
      devices.push_back(port);
    }
    if (const auto* device = controller_->GetUsbDevice(index)) {
      devices.push_back(device);
    }
    return devices;
  }

  // Lists the devices for the user, by id, once listed.
  void Offer() {
    // Web Serial adds devices as they appear, before its list. Guest: see
    // Withdraw.
    if (!listed_ || !guest_ || for_app_) {
      return;
    }
    std::vector<mojom::WebViewDevicePtr> devices;
    for (size_t i = 0; i < choices_.ids().size(); ++i) {
      devices.push_back(mojom::WebViewDevice::New(
          choices_.ids()[i], base::UTF16ToUTF8(controller_->GetOption(i))));
    }
    guest_->OfferDevices(std::move(devices));
  }

  // Runs as the shell's answer arrives, so a bad one is reported against the
  // message that carried it. Domicile's own screen answers in no message.
  void Answered(const std::optional<std::vector<int32_t>>& chosen) {
    std::vector<int32_t> ids;
    if (chosen.has_value()) {
      if (choices_.IndicesOf(*chosen, controller_->AllowMultipleSelection())
              .has_value()) {
        ids = *chosen;
      } else if (mojo::IsInMessageDispatch()) {
        mojo::ReportBadMessage(kNotAnAnswer);
      } else {
        LOG(ERROR) << "domicile: Domicile's own screen picked a device it was "
                      "not offered; the page gets none.";
      }
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&DeviceChooser::Decide,
                                  weak_factory_.GetWeakPtr(), ids));
  }

  // Picks the devices `ids` name, or cancels for none: a device picked as it
  // was unplugged leaves none. Their indices are read here, as a device
  // unplugged since the answer moves them. Deletes this.
  void Decide(const std::vector<int32_t>& ids) {
    const std::vector<size_t> indices =
        choices_.IndicesOf(ids, controller_->AllowMultipleSelection())
            .value_or(std::vector<size_t>());
    LOG(INFO) << "domicile: a <webview>'s device request was answered with "
              << indices.size() << " device(s).";
    std::unique_ptr<permissions::ChooserController> controller = Release();
    if (!indices.empty()) {
      controller->Select(indices);
    } else {
      controller->Cancel();
    }
  }

  // Deletes this and returns the controller, for one last call.
  //
  // Weak pointers go first: the controller's last call answers the page, and
  // Chrome then runs the closure Ask returned.
  std::unique_ptr<permissions::ChooserController> Release() {
    weak_factory_.InvalidateWeakPtrs();
    controller_->set_view(nullptr);
    std::unique_ptr<permissions::ChooserController> controller =
        std::move(controller_);
    GetWebContents().RemoveUserData(UserDataKey());
    return controller;
  }

  const base::WeakPtr<WebViewGuest> guest_;
  // The frame that asked, and its origin as it did.
  const content::GlobalRenderFrameHostId frame_;
  const electron_wire::Frame wire_frame_;
  const url::Origin origin_;
  const url::Origin security_origin_;
  std::unique_ptr<permissions::ChooserController> controller_;
  DeviceChoices choices_;
  // Whether the controller has listed its devices, or begun to look for them.
  bool listed_ = false;
  // Whether the page's app picks, not the shell, and the page's session, until
  // the app goes.
  bool for_app_ = false;
  base::WeakPtr<ElectronSession> app_;
  bool asked_app_ = false;
  // Once the app is asked, each option's device as it is told of it, in the
  // controller's order.
  std::vector<electron_wire::Devices> devices_;
  base::WeakPtrFactory<DeviceChooser> weak_factory_{this};

  WEB_CONTENTS_USER_DATA_KEY_DECL();
};

WEB_CONTENTS_USER_DATA_KEY_IMPL(DeviceChooser);

// Chrome's DeviceChooserOverride.
base::OnceClosure ShowDeviceChooser(
    content::RenderFrameHost* owner,
    std::unique_ptr<permissions::ChooserController> controller) {
  content::WebContents* contents =
      content::WebContents::FromRenderFrameHost(owner);
  WebViewGuest* guest = WebViewGuest::FromWebContents(contents);
  // Web Bluetooth's scanning prompt asks to allow scanning, with no device to
  // pick, so it is no chooser. Refused, as before.
  if (controller->TableViewAlwaysDisabled()) {
    LOG(WARNING) << "domicile: a page asked to scan for Bluetooth devices; it "
                    "is refused.";
    return base::DoNothing();
  }
  if (!guest) {
    LOG(WARNING) << "domicile: a page outside any <webview> asked for a "
                    "device; it gets none.";
    return base::DoNothing();
  }
  if (DeviceChooser* older = DeviceChooser::FromWebContents(contents)) {
    older->Withdraw();
  }
  DeviceChooser::CreateForWebContents(contents, *guest, *owner,
                                      std::move(controller));
  return DeviceChooser::FromWebContents(contents)->Ask();
}

// permissions::AppPicks.
bool IsAppPage(content::RenderFrameHost& frame) {
  return ElectronPage::FromWebContents(
             content::WebContents::FromRenderFrameHost(&frame)) != nullptr;
}

base::WeakPtr<ElectronSession> SessionOf(content::RenderFrameHost& frame) {
  return ElectronPage::SessionOf(
      *content::WebContents::FromRenderFrameHost(&frame));
}

bool HasAppPick(content::RenderFrameHost& frame,
                const url::Origin& origin,
                permissions::AppDevice device) {
  const base::WeakPtr<ElectronSession> session = SessionOf(frame);
  return session && session->device_picks().Has(origin, KeyOf(device));
}

void AskApp(content::RenderFrameHost& frame,
            const url::Origin& origin,
            const std::vector<permissions::AppDevice>& devices,
            base::OnceClosure done) {
  const base::WeakPtr<ElectronSession> session = SessionOf(frame);
  std::vector<permissions::AppDevice> asked;
  if (session) {
    std::ranges::copy_if(
        devices, std::back_inserter(asked), [&](permissions::AppDevice device) {
          return session->device_picks().AsksAbout(origin, KeyOf(device));
        });
  }
  if (session && asked.empty()) {
    session->AfterDevicePermissions(std::move(done));
    return;
  }
  const base::RepeatingClosure one_answered =
      base::BarrierClosure(asked.size(), std::move(done));
  for (const permissions::AppDevice device : asked) {
    session->AskDevicePermission(origin, KeyOf(device), Describe(device),
                                 one_answered);
  }
}

std::optional<std::vector<uint8_t>> AppProtectedUsbClasses(
    content::RenderFrameHost& frame) {
  const base::WeakPtr<ElectronSession> session = SessionOf(frame);
  return session ? session->usb_protected_classes() : std::nullopt;
}

void ForgetAppPick(content::RenderFrameHost& frame,
                   const url::Origin& origin,
                   permissions::AppDevice device) {
  const base::WeakPtr<ElectronSession> session = SessionOf(frame);
  if (!session) {
    return;
  }
  session->device_picks().Forget(origin, KeyOf(device));
  if (const WebViewGuest* guest = WebViewGuest::FromWebContents(
          content::WebContents::FromRenderFrameHost(&frame))) {
    session->TellDeviceRevoked(
        guest->window_id(),
        {.devices = Describe(device),
         .frame = {.process = frame.GetProcess()->GetDeprecatedID(),
                   .routing = frame.GetRoutingID()},
         .main_frame = frame.IsInPrimaryMainFrame(),
         .origin = origin.Serialize()});
  }
}

}  // namespace

void UseTheShellForDeviceChoosers() {
  chrome::SetDeviceChooserOverride(&ShowDeviceChooser);
  permissions::SetAppPicks({.is_app_page = &IsAppPage,
                            .has = &HasAppPick,
                            .ask = &AskApp,
                            .forget = &ForgetAppPick,
                            .protected_usb = &AppProtectedUsbClasses});
}

}  // namespace domicile
