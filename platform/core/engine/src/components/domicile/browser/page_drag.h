// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#ifndef COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_H_
#define COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_H_

#include <stdint.h>

#include <optional>
#include <string>
#include <vector>

#include "base/values.h"
#include "ui/base/clipboard/file_info.h"
#include "url/gurl.h"

namespace domicile {

struct DraggedLink {
  GURL url;
  std::u16string title;
};

// What a page's drag carries, as much of it as a native window can take.
struct PageDragContents {
  PageDragContents();
  PageDragContents(PageDragContents&&);
  PageDragContents& operator=(PageDragContents&&);
  ~PageDragContents();

  // Files an app drags (dragged_files.h). The browser takes out any path a page
  // puts in a drag before this is filled.
  std::vector<ui::FileInfo> files;
  std::vector<DraggedLink> links;
  std::optional<std::u16string> html;
  std::optional<std::u16string> text;
  // A dragged image: its bytes, the name to save it under, and its MIME type.
  std::vector<uint8_t> image;
  std::string image_name;
  std::string image_type;
};

// `contents` as `drag_contents` items: each one's MIME types, and its bytes in
// base64. Named as Chromium names its own drags on Wayland, which is what
// native Chromium and Electron windows read.
//
// Files go alone, as a file manager's do. Only web addresses are offered as links. A page picks what its drag carries,
// and a window reads a `file:` address as a file the person dropped on it.
base::ListValue PageDragItems(const PageDragContents& contents);

// Keeps what the drag over the shell carries until it goes over a native
// window. Called on the UI thread before the shell's page hears the drag;
// taken on the control channel's.
void CarryPageDrag(PageDragContents contents);

// The items CarryPageDrag() kept, once: nullopt until the next drag.
std::optional<base::ListValue> TakePageDragItems();

}  // namespace domicile

#endif  // COMPONENTS_DOMICILE_BROWSER_PAGE_DRAG_H_
