// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_devices.h"

#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/unguessable_token.h"
#include "device/bluetooth/public/cpp/bluetooth_uuid.h"
#include "services/device/public/mojom/hid.mojom.h"
#include "services/device/public/mojom/serial.mojom.h"
#include "services/device/public/mojom/usb_device.mojom.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"
#include "url/origin.h"

namespace domicile {
namespace {

const url::Origin A() {
  return url::Origin::Create(GURL("https://a.test/"));
}
const url::Origin B() {
  return url::Origin::Create(GURL("https://b.test/"));
}

const ElectronDeviceKey kPassing{.id = "one"};
const ElectronDeviceKey kLasting{.id = "one", .lasting = "usb:1:2:s"};
const ElectronDeviceKey kReplugged{.id = "two", .lasting = "usb:1:2:s"};

TEST(ElectronDevicesTest, APickIsOneSessionsAndOneOrigins) {
  for (const ElectronDeviceKey& device : {kPassing, kLasting}) {
    ElectronDevicePicks session;
    const ElectronDevicePicks other;
    session.Give(A(), device);

    EXPECT_TRUE(session.Has(A(), device));
    EXPECT_FALSE(session.Has(A(), {.id = "other"}));
    EXPECT_FALSE(session.Has(B(), device));
    EXPECT_FALSE(other.Has(A(), device));

    session.Forget(B(), device);
    EXPECT_TRUE(session.Has(A(), device));
    session.Forget(A(), device);
    EXPECT_FALSE(session.Has(A(), device));
  }
}

TEST(ElectronDevicesTest, APageGivesUpAllOfAHidDevicesInterfaces) {
  const ElectronDeviceKey keys{.id = "keys", .physical = "keyboard"};
  const ElectronDeviceKey lights{.id = "lights", .physical = "keyboard"};
  const ElectronDeviceKey mouse{.id = "mouse", .physical = "mouse"};
  ElectronDevicePicks session;
  for (const ElectronDeviceKey& device : {keys, lights, mouse}) {
    session.Give(A(), device);
    session.Give(B(), device);
  }

  session.Forget(A(), keys);

  EXPECT_FALSE(session.Has(A(), keys));
  EXPECT_FALSE(session.Has(A(), lights));
  EXPECT_TRUE(session.Has(A(), mouse));
  EXPECT_TRUE(session.Has(B(), lights));
}

TEST(ElectronDevicesTest, OnlyADeviceKnownAgainStaysPickedWhenReplugged) {
  ElectronDevicePicks session;
  session.Give(A(), kPassing);
  EXPECT_FALSE(session.Has(A(), {.id = "two"}));

  session.Give(A(), kLasting);
  EXPECT_TRUE(session.Has(A(), kReplugged));
}

TEST(ElectronDevicesTest, TheAppsHandlerDecidesInPlaceOfLastingPicks) {
  ElectronDevicePicks session;
  session.Give(A(), kLasting);
  EXPECT_FALSE(session.AsksAbout(A(), kLasting));

  session.SetHandled(true);
  EXPECT_TRUE(session.AsksAbout(A(), kLasting));
  EXPECT_FALSE(session.Has(A(), kLasting));
  session.Answered(A(), kLasting, true);
  EXPECT_TRUE(session.Has(A(), kLasting));
  EXPECT_FALSE(session.Has(B(), kLasting));
  // It says so of the device as plugged in now.
  EXPECT_FALSE(session.Has(A(), kReplugged));
  session.Answered(A(), kLasting, false);
  EXPECT_FALSE(session.Has(A(), kLasting));

  // A pick of one isn't kept meanwhile; the one before is.
  session.Give(B(), kLasting);
  session.Answered(B(), kLasting, true);
  session.SetHandled(false);
  EXPECT_TRUE(session.Has(A(), kLasting));
  EXPECT_FALSE(session.Has(B(), kLasting));

  // An answer that comes once it is cleared.
  session.Answered(B(), kLasting, true);
  session.SetHandled(true);
  EXPECT_FALSE(session.Has(B(), kLasting));
}

TEST(ElectronDevicesTest, AHandlerIsNotAskedAboutAPassingPick) {
  ElectronDevicePicks session;
  session.SetHandled(true);
  EXPECT_TRUE(session.AsksAbout(A(), kPassing));

  session.Give(A(), kPassing);

  EXPECT_FALSE(session.AsksAbout(A(), kPassing));
  EXPECT_TRUE(session.Has(A(), kPassing));
}

TEST(ElectronDevicesTest, AHandlerIsAskedOnlyAboutSerialPortsKnownAgain) {
  ElectronDevicePicks session;
  session.SetHandled(true);
  EXPECT_FALSE(session.AsksAbout(A(), {.id = "one", .always_asked = false}));
  EXPECT_TRUE(session.AsksAbout(
      A(), {.id = "one", .lasting = "serial:1:2:s", .always_asked = false}));
}

TEST(ElectronDevicesTest, ADeviceIsKnownAgainByItsSerialNumber) {
  auto hid = device::mojom::HidDeviceInfo::New();
  hid->guid = "guid";
  hid->vendor_id = 1;
  hid->product_id = 2;
  hid->serial_number = "s";
  EXPECT_EQ(KeyOf(*hid).id, "guid");
  EXPECT_EQ(KeyOf(*hid).lasting, std::nullopt);
  hid->product_name = "Pad";
  EXPECT_EQ(KeyOf(*hid).lasting, "hid:1:2:s");
  hid->serial_number = "";
  EXPECT_EQ(KeyOf(*hid).lasting, std::nullopt);

  auto usb = device::mojom::UsbDeviceInfo::New();
  usb->guid = "guid";
  usb->vendor_id = 1;
  usb->product_id = 2;
  EXPECT_EQ(KeyOf(*usb).id, "guid");
  EXPECT_EQ(KeyOf(*usb).lasting, std::nullopt);
  usb->serial_number = u"s";
  EXPECT_EQ(KeyOf(*usb).lasting, "usb:1:2:s");
}

TEST(ElectronDevicesTest, ASerialPortIsKnownAgainByItsDevice) {
  auto port = device::mojom::SerialPortInfo::New();
  port->token = base::UnguessableToken::Create();
  port->path = base::FilePath("/dev/ttyUSB0");
  port->has_vendor_id = true;
  port->vendor_id = 1;
  port->has_product_id = true;
  port->product_id = 2;
  port->serial_number = "s";
  EXPECT_EQ(KeyOf(*port).id, port->token.ToString());
  EXPECT_FALSE(KeyOf(*port).always_asked);
  EXPECT_EQ(KeyOf(*port).lasting, std::nullopt);
  port->display_name = "Board";
  EXPECT_EQ(KeyOf(*port).lasting, "serial:1:2:s");
  port->serial_number = std::nullopt;
  EXPECT_EQ(KeyOf(*port).lasting, std::nullopt);

  port->bluetooth_service_class_id =
      device::BluetoothUUID("00001101-0000-1000-8000-00805f9b34fb");
  EXPECT_EQ(KeyOf(*port).lasting, "bluetooth:/dev/ttyUSB0");
  EXPECT_EQ(DescribeSerialPort(*port).bluetooth_path, "/dev/ttyUSB0");
}

TEST(ElectronDevicesTest, AHidDeviceIsPickedByItsPhysicalId) {
  auto device = device::mojom::HidDeviceInfo::New();
  device->guid = "guid";
  device->vendor_id = 0x2c97;
  device->product_id = 1;
  EXPECT_EQ(DescribeHidDevice(*device, "Wallet"),
            (electron_wire::HidDevice{.guid = "guid",
                                      .id = "guid",
                                      .name = "Wallet",
                                      .product_id = 1,
                                      .vendor_id = 0x2c97}));

  device->physical_device_id = "physical";
  EXPECT_EQ(KeyOf(*device).physical, "physical");
  device->product_name = "Wallet";
  device->serial_number = "7";
  auto collection = device::mojom::HidCollectionInfo::New();
  collection->usage = device::mojom::HidUsageAndPage::New(6, 1);
  collection->collection_type = 1;
  device->collections.push_back(std::move(collection));
  EXPECT_EQ(DescribeHidDevice(*device, "Wallet"),
            (electron_wire::HidDevice{
                .collections = {{.type = 1, .usage = 6, .usage_page = 1}},
                .id = "physical",
                .name = "Wallet",
                .product_id = 1,
                .serial_number = "7",
                .vendor_id = 0x2c97}));
}

device::mojom::HidCollectionInfoPtr Collection(uint16_t usage) {
  auto collection = device::mojom::HidCollectionInfo::New();
  collection->usage = device::mojom::HidUsageAndPage::New(usage, 1);
  return collection;
}

TEST(ElectronDevicesTest, AHidDevicesCollectionsNameTheOneTheyAreIn) {
  auto device = device::mojom::HidDeviceInfo::New();
  for (uint16_t usage : {1, 4}) {
    device->collections.push_back(Collection(usage));
  }
  device->collections[0]->children.push_back(Collection(2));
  device->collections[0]->children[0]->children.push_back(Collection(3));

  EXPECT_EQ(DescribeHidDevice(*device, "Pad").collections,
            (std::vector<electron_wire::HidCollection>{
                {.usage = 1, .usage_page = 1},
                {.parent = 0, .usage = 2, .usage_page = 1},
                {.parent = 1, .usage = 3, .usage_page = 1},
                {.usage = 4, .usage_page = 1}}));
}

TEST(ElectronDevicesTest, AHidDeviceSaysItsReports) {
  auto item = device::mojom::HidReportItem::New();
  item->usage_minimum = device::mojom::HidUsageAndPage::New(1, 9);
  item->usage_maximum = device::mojom::HidUsageAndPage::New(3, 0xffff);
  item->is_range = true;
  item->is_variable = true;
  item->report_count = 3;
  item->unit = 0xf0000011;
  auto listed = device::mojom::HidReportItem::New();
  listed->usage_minimum = device::mojom::HidUsageAndPage::New();
  listed->usage_maximum = device::mojom::HidUsageAndPage::New();
  listed->usages.push_back(device::mojom::HidUsageAndPage::New(4, 1));
  auto report = device::mojom::HidReportDescription::New();
  report->report_id = 5;
  report->items.push_back(std::move(item));
  report->items.push_back(std::move(listed));
  auto device = device::mojom::HidDeviceInfo::New();
  device->collections.push_back(Collection(1));
  device->collections[0]->output_reports.push_back(std::move(report));

  const electron_wire::HidCollection described =
      DescribeHidDevice(*device, "Pad").collections[0];
  EXPECT_TRUE(described.input_reports.empty());
  EXPECT_TRUE(described.feature_reports.empty());
  EXPECT_EQ(
      described.output_reports,
      (std::vector<electron_wire::HidReport>{
          {.id = 5,
           .items = {{.has_preferred_state = true,
                      .is_absolute = true,
                      .is_linear = true,
                      .is_range = true,
                      .report_count = 3,
                      .unit = static_cast<int32_t>(0xf0000011),
                      .usages = {0x90001, static_cast<int32_t>(0xffff0003)}},
                     {.has_preferred_state = true,
                      .is_absolute = true,
                      .is_array = true,
                      .is_linear = true,
                      .usages = {0x10004}}}}}));
}

TEST(ElectronDevicesTest, AUsbDeviceSaysItsConfigurations) {
  auto alternate = device::mojom::UsbAlternateInterfaceInfo::New();
  alternate->alternate_setting = 1;
  alternate->class_code = 2;
  alternate->subclass_code = 3;
  alternate->protocol_code = 4;
  alternate->interface_name = u"Data";
  for (const auto type : {device::mojom::UsbTransferType::BULK,
                          device::mojom::UsbTransferType::CONTROL}) {
    auto endpoint = device::mojom::UsbEndpointInfo::New();
    endpoint->endpoint_number = 5;
    endpoint->direction = device::mojom::UsbTransferDirection::INBOUND;
    endpoint->type = type;
    endpoint->packet_size = 64;
    alternate->endpoints.push_back(std::move(endpoint));
  }
  auto interface = device::mojom::UsbInterfaceInfo::New();
  interface->interface_number = 6;
  interface->alternates.push_back(std::move(alternate));
  auto configuration = device::mojom::UsbConfigurationInfo::New();
  configuration->configuration_value = 7;
  configuration->interfaces.push_back(std::move(interface));
  auto device = device::mojom::UsbDeviceInfo::New();
  device->active_configuration = 7;
  device->configurations.push_back(std::move(configuration));

  const electron_wire::UsbDevice described = DescribeUsbDevice(*device);
  EXPECT_EQ(described.active_configuration, 7);
  EXPECT_EQ(
      described.configurations,
      (std::vector<electron_wire::UsbConfiguration>{
          {.interfaces =
               {{.alternates =
                     {{.endpoints =
                           {{.inbound = true,
                             .number = 5,
                             .packet_size = 64,
                             .type = electron_wire::UsbEndpointType::kBulk}},
                       .interface_class = 2,
                       .interface_protocol = 4,
                       .interface_subclass = 3,
                       .name = "Data",
                       .setting = 1}},
                 .number = 6}},
           .value = 7}}));
}

TEST(ElectronDevicesTest, ASerialPortSaysWhatItKnows) {
  auto port = device::mojom::SerialPortInfo::New();
  port->token = base::UnguessableToken::Create();
  port->path = base::FilePath("/dev/ttyS0");
  EXPECT_EQ(DescribeSerialPort(*port),
            (electron_wire::SerialPort{.id = port->token.ToString(),
                                       .name = "ttyS0"}));

  port->has_vendor_id = true;
  port->vendor_id = 0x1234;
  port->has_product_id = true;
  port->product_id = 0;
  port->display_name = "Board";
  port->serial_number = "7";
  EXPECT_EQ(DescribeSerialPort(*port),
            (electron_wire::SerialPort{.display_name = "Board",
                                       .id = port->token.ToString(),
                                       .name = "ttyS0",
                                       .product_id = 0,
                                       .serial_number = "7",
                                       .vendor_id = 0x1234}));
}

TEST(ElectronDevicesTest, AUsbDeviceIsPickedByItsGuid) {
  auto device = device::mojom::UsbDeviceInfo::New();
  device->guid = "guid";
  device->vendor_id = 1;
  device->product_id = 2;
  device->class_code = 3;
  device->usb_version_major = 2;
  device->manufacturer_name = u"";
  EXPECT_EQ(DescribeUsbDevice(*device),
            (electron_wire::UsbDevice{.device_class = 3,
                                      .id = "guid",
                                      .product_id = 2,
                                      .usb_version_major = 2,
                                      .vendor_id = 1}));

  device->product_name = u"Board";
  device->manufacturer_name = u"Maker";
  device->serial_number = u"7";
  const electron_wire::UsbDevice described = DescribeUsbDevice(*device);
  EXPECT_EQ(described.product_name, "Board");
  EXPECT_EQ(described.manufacturer_name, "Maker");
  EXPECT_EQ(described.serial_number, "7");
}

}  // namespace
}  // namespace domicile
