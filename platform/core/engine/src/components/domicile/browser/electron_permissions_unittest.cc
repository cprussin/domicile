// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_permissions.h"

#include <optional>

#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/blink/public/common/permissions/permission_utils.h"

namespace domicile {
namespace {

TEST(ElectronPermissionsTest, NamesEachTypeAsElectronDoes) {
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::MIDI_SYSEX),
            "midiSysex");
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::CLIPBOARD_READ_WRITE),
            "clipboard-read");
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::LOCAL_FONTS),
            "local-fonts");
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::AUDIO_CAPTURE),
            "media");
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::VIDEO_CAPTURE),
            "media");
  EXPECT_EQ(ElectronPermissionName(blink::PermissionType::GPU), "unknown");
}

TEST(ElectronPermissionsTest, AChecksNameTellsMediasKindsApart) {
  EXPECT_EQ(ElectronPermissionCheckName(blink::PermissionType::AUDIO_CAPTURE),
            "media:audio");
  EXPECT_EQ(ElectronPermissionCheckName(blink::PermissionType::VIDEO_CAPTURE),
            "media:video");
  EXPECT_EQ(
      ElectronPermissionCheckName(blink::PermissionType::CAMERA_PAN_TILT_ZOOM),
      "media:video");
  EXPECT_EQ(ElectronPermissionCheckName(blink::PermissionType::NOTIFICATIONS),
            "notifications");
  EXPECT_EQ(ElectronPermissionCheckName(blink::PermissionType::NFC),
            std::nullopt);
}

}  // namespace
}  // namespace domicile
