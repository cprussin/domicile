// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/electron_permissions.h"

#include <optional>
#include <string_view>

namespace domicile {

std::string_view ElectronPermissionName(blink::PermissionType type) {
  // No default arm, so a new type fails the build until it is named here.
  switch (type) {
    case blink::PermissionType::MIDI_SYSEX:
      return "midiSysex";
    case blink::PermissionType::NOTIFICATIONS:
      return "notifications";
    case blink::PermissionType::GEOLOCATION:
      return "geolocation";
    case blink::PermissionType::PROTECTED_MEDIA_IDENTIFIER:
      return "mediaKeySystem";
    case blink::PermissionType::MIDI:
      return "midi";
    case blink::PermissionType::PERSISTENT_STORAGE:
      return "persistent-storage";
    case blink::PermissionType::AUDIO_CAPTURE:
    case blink::PermissionType::VIDEO_CAPTURE:
    case blink::PermissionType::CAMERA_PAN_TILT_ZOOM:
      return "media";
    case blink::PermissionType::BACKGROUND_SYNC:
      return "background-sync";
    case blink::PermissionType::SENSORS:
      return "sensors";
    case blink::PermissionType::PAYMENT_HANDLER:
      return "payment-handler";
    case blink::PermissionType::BACKGROUND_FETCH:
      return "background-fetch";
    case blink::PermissionType::IDLE_DETECTION:
      return "idle-detection";
    case blink::PermissionType::PERIODIC_BACKGROUND_SYNC:
      return "periodic-background-sync";
    case blink::PermissionType::WAKE_LOCK_SCREEN:
      return "screen-wake-lock";
    case blink::PermissionType::WAKE_LOCK_SYSTEM:
      return "system-wake-lock";
    case blink::PermissionType::NFC:
      return "nfc";
    case blink::PermissionType::CLIPBOARD_READ_WRITE:
      return "clipboard-read";
    case blink::PermissionType::CLIPBOARD_SANITIZED_WRITE:
      return "clipboard-sanitized-write";
    case blink::PermissionType::VR:
      return "vr";
    case blink::PermissionType::AR:
      return "ar";
    case blink::PermissionType::STORAGE_ACCESS_GRANT:
      return "storage-access";
    case blink::PermissionType::WINDOW_MANAGEMENT:
      return "window-management";
    case blink::PermissionType::LOCAL_FONTS:
      return "local-fonts";
    case blink::PermissionType::DISPLAY_CAPTURE:
      return "display-capture";
    case blink::PermissionType::CAPTURED_SURFACE_CONTROL:
      return "captured-surface-control";
    case blink::PermissionType::SMART_CARD:
      return "smart-card";
    case blink::PermissionType::WEB_PRINTING:
      return "web-printing";
    case blink::PermissionType::SPEAKER_SELECTION:
      return "speaker-selection";
    case blink::PermissionType::KEYBOARD_LOCK:
      return "keyboardLock";
    case blink::PermissionType::POINTER_LOCK:
      return "pointerLock";
    case blink::PermissionType::AUTOMATIC_FULLSCREEN:
      return "automatic-fullscreen";
    case blink::PermissionType::HAND_TRACKING:
      return "hand-tracking";
    case blink::PermissionType::WEB_APP_INSTALLATION:
      return "web-app-installation";
    case blink::PermissionType::LOCAL_NETWORK_ACCESS:
      return "local-network-access";
    case blink::PermissionType::LOCAL_NETWORK:
      return "local-network";
    case blink::PermissionType::LOOPBACK_NETWORK:
      return "loopback-network";
    case blink::PermissionType::GEOLOCATION_APPROXIMATE:
      return "geolocation-approximate";
    // Newer than Electron's names, which calls such a type this.
    case blink::PermissionType::PUBLIC_KEY_CREDENTIALS_REMOTE_CLIENT_DATA_JSON:
    case blink::PermissionType::GPU:
    case blink::PermissionType::NUM:
      return "unknown";
  }
}

std::optional<std::string_view> ElectronPermissionCheckName(
    blink::PermissionType type) {
  switch (type) {
    case blink::PermissionType::AUDIO_CAPTURE:
      return "media:audio";
    case blink::PermissionType::CAMERA_PAN_TILT_ZOOM:
    case blink::PermissionType::VIDEO_CAPTURE:
      return "media:video";
    case blink::PermissionType::BACKGROUND_FETCH:
    case blink::PermissionType::BACKGROUND_SYNC:
    case blink::PermissionType::CLIPBOARD_READ_WRITE:
    case blink::PermissionType::CLIPBOARD_SANITIZED_WRITE:
    case blink::PermissionType::DISPLAY_CAPTURE:
    case blink::PermissionType::GEOLOCATION:
    case blink::PermissionType::IDLE_DETECTION:
    case blink::PermissionType::KEYBOARD_LOCK:
    case blink::PermissionType::LOCAL_FONTS:
    case blink::PermissionType::LOCAL_NETWORK:
    case blink::PermissionType::LOCAL_NETWORK_ACCESS:
    case blink::PermissionType::LOOPBACK_NETWORK:
    case blink::PermissionType::MIDI:
    case blink::PermissionType::MIDI_SYSEX:
    case blink::PermissionType::NOTIFICATIONS:
    case blink::PermissionType::PAYMENT_HANDLER:
    case blink::PermissionType::PERIODIC_BACKGROUND_SYNC:
    case blink::PermissionType::PERSISTENT_STORAGE:
    case blink::PermissionType::POINTER_LOCK:
    case blink::PermissionType::PROTECTED_MEDIA_IDENTIFIER:
    case blink::PermissionType::SENSORS:
    case blink::PermissionType::SPEAKER_SELECTION:
    case blink::PermissionType::STORAGE_ACCESS_GRANT:
    case blink::PermissionType::WAKE_LOCK_SCREEN:
    case blink::PermissionType::WINDOW_MANAGEMENT:
      return ElectronPermissionName(type);
    default:
      return std::nullopt;
  }
}

}  // namespace domicile
