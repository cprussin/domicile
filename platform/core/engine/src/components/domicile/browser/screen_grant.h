// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_SCREEN_GRANT_H_
#define COMPONENTS_DOMICILE_BROWSER_SCREEN_GRANT_H_

#include <optional>
#include <string>

namespace domicile {

// What an app whose page asked to capture a screen or a window lets it have.
struct ScreenGrant {
  // The desk's id of the browser window to share, or nothing when the user
  // picks in the desktop's picker.
  std::optional<std::string> window;
  // Whether the page hears what is shared, if it asked to.
  bool audio = true;
  // The desk's id of the browser window it hears in place of what is shared.
  std::optional<std::string> sound_window;
  // Whether that sound stops playing aloud while the page hears it, or nothing
  // when the page's own suppressLocalAudioPlayback says.
  std::optional<bool> mute;

  friend bool operator==(const ScreenGrant&, const ScreenGrant&) = default;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_SCREEN_GRANT_H_
