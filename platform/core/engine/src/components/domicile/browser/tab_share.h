// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_TAB_SHARE_H_
#define COMPONENTS_DOMICILE_BROWSER_TAB_SHARE_H_

#include <string>
#include <vector>

#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "content/public/browser/desktop_media_id.h"
#include "content/public/browser/media_stream_request.h"

namespace domicile {

// Reports a page's capture of a browser window as a tab while it runs, for the
// shell to mark the window as shared. Content owns it: it says when the capture
// starts, and destroys this when it ends or shows another tab, which gets its
// own.
class TabShare final : public content::MediaStreamUI {
 public:
  // Reports a capture until the returned runner runs. `stop` ends it, and
  // `change` has it show another tab. `change` is null when the page asked
  // that its capture stay on one, with `surfaceSwitching: "exclude"`.
  using Report =
      base::OnceCallback<base::ScopedClosureRunner(base::RepeatingClosure stop,
                                                   SourceCallback change)>;

  explicit TabShare(Report report);

  TabShare(const TabShare&) = delete;
  TabShare& operator=(const TabShare&) = delete;

  ~TabShare() override;

  // content::MediaStreamUI:
  gfx::NativeViewId OnStarted(
      base::RepeatingClosure stop,
      SourceCallback source,
      const std::string& label,
      std::vector<content::DesktopMediaID> screen_capture_ids,
      StateChangeCallback state_change) override;
  void OnDeviceStoppedForSourceChange(
      const std::string& label,
      const content::DesktopMediaID& old_media_id,
      const content::DesktopMediaID& new_media_id,
      bool captured_surface_control_active) override;
  void OnDeviceStopped(const std::string& label,
                       const content::DesktopMediaID& media_id) override;

 private:
  Report report_;
  base::ScopedClosureRunner reported_;
};

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_TAB_SHARE_H_
