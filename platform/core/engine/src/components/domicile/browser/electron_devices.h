// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_ELECTRON_DEVICES_H_
#define COMPONENTS_DOMICILE_BROWSER_ELECTRON_DEVICES_H_

#include <map>
#include <optional>
#include <set>
#include <string>
#include <utility>

#include "components/domicile/common/electron_events.h"
#include "url/origin.h"

namespace device::mojom {
class HidDeviceInfo;
class SerialPortInfo;
class UsbDeviceInfo;
}  // namespace device::mojom

namespace domicile {

// How a device is known, as in Electron.
struct ElectronDeviceKey {
  // The engine's id for it while it stays plugged in: a guid, or a port's
  // token.
  std::string id;
  // What it is known by when it is plugged in again: its ids and its serial
  // number. Nothing for a device that has too little of its own to say.
  std::optional<std::string> lasting;
  // Whether the app's device permission handler is asked about it even without
  // `lasting`: about any device but a serial port.
  bool always_asked = true;
  // The HID device it is an interface of. A page gives them all up at once.
  std::string physical;
};
ElectronDeviceKey KeyOf(const device::mojom::HidDeviceInfo& device);
ElectronDeviceKey KeyOf(const device::mojom::SerialPortInfo& port);
ElectronDeviceKey KeyOf(const device::mojom::UsbDeviceInfo& device);

// The HID, USB and serial devices one session's pages may use: those its app
// picked or, while the app has a device permission handler, those it allows. As
// in Electron, they are the session's own and end with it: nothing is kept in
// the user's profile, where the same site in a browser window would have the
// device too.
class ElectronDevicePicks {
 public:
  ElectronDevicePicks();
  ElectronDevicePicks(const ElectronDevicePicks&) = delete;
  ElectronDevicePicks& operator=(const ElectronDevicePicks&) = delete;
  ~ElectronDevicePicks();

  // The app picked `device` for `origin`. While its handler decides, a device
  // with a lasting key isn't kept: the handler is asked about it instead.
  void Give(const url::Origin& origin, const ElectronDeviceKey& device);
  // Whether `origin` may use `device`: by a pick, or the handler's last answer.
  bool Has(const url::Origin& origin, const ElectronDeviceKey& device) const;
  // `origin`'s page gave `device` up.
  void Forget(const url::Origin& origin, const ElectronDeviceKey& device);

  // The app's device permission handler was set, or cleared: its answers
  // before count no more.
  void SetHandled(bool handled);
  // Whether the handler is to be asked before `origin` uses `device`.
  bool AsksAbout(const url::Origin& origin,
                 const ElectronDeviceKey& device) const;
  void Answered(const url::Origin& origin,
                const ElectronDeviceKey& device,
                bool allowed);

 private:
  using Devices = std::set<std::pair<url::Origin, std::string>>;

  // Picked, by the engine's id, each with its key's `physical`, and by lasting
  // key.
  std::map<Devices::value_type, std::string> picked_;
  Devices lasting_;
  bool handled_ = false;
  // What the handler last allowed, by the engine's id.
  Devices allowed_;
};

// Devices as an app is told of them, in Electron's terms. `name` is Chrome's
// name for the device.
electron_wire::HidDevice DescribeHidDevice(
    const device::mojom::HidDeviceInfo& device,
    std::string name);
electron_wire::SerialPort DescribeSerialPort(
    const device::mojom::SerialPortInfo& port);
electron_wire::UsbDevice DescribeUsbDevice(
    const device::mojom::UsbDeviceInfo& device);

// The USB interface classes `names` are.
std::vector<uint8_t> UsbClassesOf(
    const std::vector<electron_wire::UsbProtectedClass>& names);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_ELECTRON_DEVICES_H_
