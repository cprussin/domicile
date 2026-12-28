// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_WINDOW_DRAG_H_
#define COMPONENTS_DOMICILE_BROWSER_WINDOW_DRAG_H_

#include <stdint.h>

#include <optional>
#include <string>
#include <vector>

#include "components/domicile/common/host_lines.h"
#include "ui/base/clipboard/file_info.h"
#include "url/gurl.h"

namespace domicile {

// What a native window's drag carries, as much of it as a page can take.
struct WindowDragContents {
  WindowDragContents();
  WindowDragContents(WindowDragContents&&);
  WindowDragContents& operator=(WindowDragContents&&);
  ~WindowDragContents();

  std::vector<ui::FileInfo> files;
  // A web address, or empty, and its title.
  GURL link;
  std::u16string title;
  std::optional<std::u16string> html;
  std::optional<std::u16string> text;
  // An image's bytes, and the file name extension of its type.
  std::vector<uint8_t> image;
  std::string image_extension;
};

// The contents of the compositor's `window_drag`. Anything a page can't take
// is left out, so a drag may carry nothing.
WindowDragContents WindowDragContentsOf(const wire::HostLineWindowDrag& line);

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_WINDOW_DRAG_H_
