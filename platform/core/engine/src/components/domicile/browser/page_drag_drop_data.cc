// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_drag_drop_data.h"

#include <optional>

#include "base/check.h"
#include "base/files/file_path.h"
#include "content/public/common/drop_data.h"
#include "net/base/mime_util.h"

namespace domicile {

PageDragContents ContentsOfDrop(const content::DropData& data) {
  PageDragContents contents;
  contents.files = data.filenames;
  for (const auto& info : data.url_infos) {
    contents.links.push_back({info.url, info.title});
  }
  contents.html = data.html;
  contents.text = data.text;
  // Null for contents that are not an image.
  const std::optional<base::FilePath> name =
      data.GetSafeFilenameForImageFileContents();
  if (name && !data.file_contents.empty()) {
    contents.image = data.file_contents;
    contents.image_name = name->AsUTF8Unsafe();
    CHECK(net::GetWellKnownMimeTypeFromExtension(
        data.file_contents_filename_extension, &contents.image_type));
  }
  return contents;
}

}  // namespace domicile
