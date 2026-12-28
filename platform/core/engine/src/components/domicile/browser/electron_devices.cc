// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_devices.h"

#include <algorithm>
#include <cstdint>
#include <iterator>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/notreached.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/utf_string_conversions.h"
#include "device/bluetooth/public/cpp/bluetooth_uuid.h"
#include "services/device/public/mojom/hid.mojom.h"
#include "services/device/public/mojom/serial.mojom.h"
#include "services/device/public/mojom/usb_device.mojom.h"

namespace domicile {
namespace {

std::optional<std::string> UnlessEmpty(std::string text) {
  return text.empty() ? std::nullopt : std::optional(std::move(text));
}

std::optional<std::string> UnlessEmpty(
    const std::optional<std::u16string>& text) {
  return UnlessEmpty(base::UTF16ToUTF8(text.value_or(u"")));
}

// `kind` keeps one kind's devices apart from another's.
std::string LastingKey(std::string_view kind,
                       int vendor,
                       int product,
                       std::string_view serial_number) {
  return base::StrCat({kind, ":", base::NumberToString(vendor), ":",
                       base::NumberToString(product), ":", serial_number});
}

// The path of the Bluetooth device `port` is, if it is one.
std::optional<std::string> BluetoothPath(
    const device::mojom::SerialPortInfo& port) {
  return port.bluetooth_service_class_id &&
                 port.bluetooth_service_class_id->IsValid()
             ? UnlessEmpty(base::UTF16ToUTF8(port.path.LossyDisplayName()))
             : std::nullopt;
}

int32_t Packed(const device::mojom::HidUsageAndPage& usage) {
  return static_cast<int32_t>(static_cast<uint32_t>(usage.usage_page) << 16 |
                              usage.usage);
}

std::vector<electron_wire::HidReport> DescribeReports(
    const std::vector<device::mojom::HidReportDescriptionPtr>& reports) {
  std::vector<electron_wire::HidReport> described;
  for (const device::mojom::HidReportDescriptionPtr& report : reports) {
    electron_wire::HidReport& to = described.emplace_back(
        electron_wire::HidReport{.id = report->report_id});
    for (const device::mojom::HidReportItemPtr& item : report->items) {
      std::vector<int32_t> usages;
      if (item->is_range) {
        usages = {Packed(*item->usage_minimum), Packed(*item->usage_maximum)};
      } else {
        for (const device::mojom::HidUsageAndPagePtr& usage : item->usages) {
          usages.push_back(Packed(*usage));
        }
      }
      to.items.push_back(
          {.has_null = item->has_null_position,
           .has_preferred_state = !item->no_preferred_state,
           .is_absolute = !item->is_relative,
           .is_array = !item->is_variable,
           .is_buffered_bytes = item->is_buffered_bytes,
           .is_constant = item->is_constant,
           .is_linear = !item->is_non_linear,
           .is_range = item->is_range,
           .is_volatile = item->is_volatile,
           .logical_maximum = item->logical_maximum,
           .logical_minimum = item->logical_minimum,
           .physical_maximum = item->physical_maximum,
           .physical_minimum = item->physical_minimum,
           .report_count = static_cast<int32_t>(item->report_count),
           .report_size = static_cast<int32_t>(item->report_size),
           .unit = static_cast<int32_t>(item->unit),
           .unit_exponent = static_cast<int32_t>(item->unit_exponent),
           .usages = std::move(usages),
           .wrap = item->wrap});
    }
  }
  return described;
}

// Adds `collections`, in the collection at `parent` if any, each before those
// in it.
void AddCollections(
    const std::vector<device::mojom::HidCollectionInfoPtr>& collections,
    std::optional<int32_t> parent,
    std::vector<electron_wire::HidCollection>& to) {
  for (const device::mojom::HidCollectionInfoPtr& collection : collections) {
    const int32_t place = static_cast<int32_t>(to.size());
    to.push_back(
        {.feature_reports = DescribeReports(collection->feature_reports),
         .input_reports = DescribeReports(collection->input_reports),
         .output_reports = DescribeReports(collection->output_reports),
         .parent = parent,
         .type = static_cast<int32_t>(collection->collection_type),
         .usage = collection->usage->usage,
         .usage_page = collection->usage->usage_page});
    AddCollections(collection->children, place, to);
  }
}

// How `endpoint` transfers, or nothing for a control endpoint, which no
// interface lists.
std::optional<electron_wire::UsbEndpointType> TypeOf(
    const device::mojom::UsbEndpointInfo& endpoint) {
  switch (endpoint.type) {
    case device::mojom::UsbTransferType::BULK:
      return electron_wire::UsbEndpointType::kBulk;
    case device::mojom::UsbTransferType::INTERRUPT:
      return electron_wire::UsbEndpointType::kInterrupt;
    case device::mojom::UsbTransferType::ISOCHRONOUS:
      return electron_wire::UsbEndpointType::kIsochronous;
    case device::mojom::UsbTransferType::CONTROL:
      return std::nullopt;
  }
}

electron_wire::UsbInterface DescribeInterface(
    const device::mojom::UsbInterfaceInfo& interface) {
  electron_wire::UsbInterface described{.number = interface.interface_number};
  for (const device::mojom::UsbAlternateInterfaceInfoPtr& alternate :
       interface.alternates) {
    electron_wire::UsbAlternate& to =
        described.alternates.emplace_back(electron_wire::UsbAlternate{
            .interface_class = alternate->class_code,
            .interface_protocol = alternate->protocol_code,
            .interface_subclass = alternate->subclass_code,
            .name = base::UTF16ToUTF8(alternate->interface_name.value_or(u"")),
            .setting = alternate->alternate_setting});
    for (const device::mojom::UsbEndpointInfoPtr& endpoint :
         alternate->endpoints) {
      if (const auto type = TypeOf(*endpoint)) {
        to.endpoints.push_back(
            {.inbound = endpoint->direction ==
                        device::mojom::UsbTransferDirection::INBOUND,
             .number = endpoint->endpoint_number,
             .packet_size = static_cast<int32_t>(endpoint->packet_size),
             .type = *type});
      }
    }
  }
  return described;
}

uint8_t UsbClassOf(electron_wire::UsbProtectedClass name) {
  switch (name) {
    case electron_wire::UsbProtectedClass::kAudio:
      return device::mojom::kUsbAudioClass;
    case electron_wire::UsbProtectedClass::kHid:
      return device::mojom::kUsbHidClass;
    case electron_wire::UsbProtectedClass::kMassStorage:
      return device::mojom::kUsbMassStorageClass;
    case electron_wire::UsbProtectedClass::kSmartCard:
      return device::mojom::kUsbSmartCardClass;
    case electron_wire::UsbProtectedClass::kVideo:
      return device::mojom::kUsbVideoClass;
    case electron_wire::UsbProtectedClass::kAudioVideo:
      return device::mojom::kUsbAudioVideoClass;
    case electron_wire::UsbProtectedClass::kWireless:
      return device::mojom::kUsbWirelessClass;
  }
  NOTREACHED();
}

}  // namespace

ElectronDeviceKey KeyOf(const device::mojom::HidDeviceInfo& device) {
  ElectronDeviceKey key{.id = device.guid,
                        .physical = device.physical_device_id};
  if (!device.serial_number.empty() && !device.product_name.empty()) {
    key.lasting = LastingKey("hid", device.vendor_id, device.product_id,
                             device.serial_number);
  }
  return key;
}

ElectronDeviceKey KeyOf(const device::mojom::SerialPortInfo& port) {
  ElectronDeviceKey key{.id = port.token.ToString(), .always_asked = false};
  if (port.display_name.value_or("").empty()) {
    return key;
  }
  if (const std::optional<std::string> path = BluetoothPath(port)) {
    // Electron takes every Bluetooth port for the same one.
    key.lasting = "bluetooth:" + *path;
  } else if (port.has_vendor_id && port.has_product_id &&
             !port.serial_number.value_or("").empty()) {
    key.lasting = LastingKey("serial", port.vendor_id, port.product_id,
                             *port.serial_number);
  }
  return key;
}

ElectronDeviceKey KeyOf(const device::mojom::UsbDeviceInfo& device) {
  ElectronDeviceKey key{.id = device.guid};
  if (const auto serial_number = UnlessEmpty(device.serial_number)) {
    key.lasting =
        LastingKey("usb", device.vendor_id, device.product_id, *serial_number);
  }
  return key;
}

ElectronDevicePicks::ElectronDevicePicks() = default;
ElectronDevicePicks::~ElectronDevicePicks() = default;

void ElectronDevicePicks::Give(const url::Origin& origin,
                               const ElectronDeviceKey& device) {
  if (!device.lasting) {
    picked_.insert_or_assign({origin, device.id}, device.physical);
  } else if (!handled_) {
    lasting_.emplace(origin, *device.lasting);
  }
}

bool ElectronDevicePicks::Has(const url::Origin& origin,
                              const ElectronDeviceKey& device) const {
  return picked_.contains({origin, device.id}) ||
         (handled_
              ? allowed_.contains({origin, device.id})
              : device.lasting && lasting_.contains({origin, *device.lasting}));
}

void ElectronDevicePicks::Forget(const url::Origin& origin,
                                 const ElectronDeviceKey& device) {
  std::erase_if(picked_, [&](const auto& picked) {
    const auto& [whose, id] = picked.first;
    return whose == origin &&
           (id == device.id ||
            (!device.physical.empty() && picked.second == device.physical));
  });
  if (device.lasting) {
    lasting_.erase({origin, *device.lasting});
  }
}

void ElectronDevicePicks::SetHandled(bool handled) {
  handled_ = handled;
  allowed_.clear();
}

bool ElectronDevicePicks::AsksAbout(const url::Origin& origin,
                                    const ElectronDeviceKey& device) const {
  return handled_ && (device.lasting || device.always_asked) &&
         !picked_.contains({origin, device.id});
}

void ElectronDevicePicks::Answered(const url::Origin& origin,
                                   const ElectronDeviceKey& device,
                                   bool allowed) {
  // A handler cleared since has no say.
  if (allowed && handled_) {
    allowed_.emplace(origin, device.id);
  } else {
    allowed_.erase({origin, device.id});
  }
}

electron_wire::HidDevice DescribeHidDevice(
    const device::mojom::HidDeviceInfo& device,
    std::string name) {
  // Its serial number stands for it, as in Electron, or its guid.
  const bool lasting = KeyOf(device).lasting.has_value();
  electron_wire::HidDevice described{
      .guid = lasting ? std::nullopt : std::optional(device.guid),
      // One device's interfaces share its physical id, as in Electron.
      .id = device.physical_device_id.empty() ? device.guid
                                              : device.physical_device_id,
      .name = std::move(name),
      .product_id = device.product_id,
      .serial_number =
          lasting ? std::optional(device.serial_number) : std::nullopt,
      .vendor_id = device.vendor_id};
  AddCollections(device.collections, std::nullopt, described.collections);
  return described;
}

electron_wire::SerialPort DescribeSerialPort(
    const device::mojom::SerialPortInfo& port) {
  return {.bluetooth_path = BluetoothPath(port),
          .display_name = UnlessEmpty(port.display_name.value_or("")),
          .id = port.token.ToString(),
          .name = base::UTF16ToUTF8(port.path.BaseName().LossyDisplayName()),
          .product_id = port.has_product_id
                            ? std::optional<int32_t>(port.product_id)
                            : std::nullopt,
          .serial_number = UnlessEmpty(port.serial_number.value_or("")),
          .vendor_id = port.has_vendor_id
                           ? std::optional<int32_t>(port.vendor_id)
                           : std::nullopt};
}

electron_wire::UsbDevice DescribeUsbDevice(
    const device::mojom::UsbDeviceInfo& device) {
  std::vector<electron_wire::UsbConfiguration> configurations;
  for (const device::mojom::UsbConfigurationInfoPtr& configuration :
       device.configurations) {
    electron_wire::UsbConfiguration& to =
        configurations.emplace_back(electron_wire::UsbConfiguration{
            .name = base::UTF16ToUTF8(
                configuration->configuration_name.value_or(u"")),
            .value = configuration->configuration_value});
    for (const device::mojom::UsbInterfaceInfoPtr& interface :
         configuration->interfaces) {
      to.interfaces.push_back(DescribeInterface(*interface));
    }
  }
  return {.active_configuration = device.active_configuration,
          .configurations = std::move(configurations),
          .device_class = device.class_code,
          .device_protocol = device.protocol_code,
          .device_subclass = device.subclass_code,
          .device_version_major = device.device_version_major,
          .device_version_minor = device.device_version_minor,
          .device_version_subminor = device.device_version_subminor,
          .id = device.guid,
          .manufacturer_name = UnlessEmpty(device.manufacturer_name),
          .product_id = device.product_id,
          .product_name = base::UTF16ToUTF8(device.product_name.value_or(u"")),
          .serial_number = UnlessEmpty(device.serial_number),
          .usb_version_major = device.usb_version_major,
          .usb_version_minor = device.usb_version_minor,
          .usb_version_subminor = device.usb_version_subminor,
          .vendor_id = device.vendor_id};
}

std::vector<uint8_t> UsbClassesOf(
    const std::vector<electron_wire::UsbProtectedClass>& names) {
  std::vector<uint8_t> classes;
  std::ranges::transform(names, std::back_inserter(classes), &UsbClassOf);
  return classes;
}

}  // namespace domicile
