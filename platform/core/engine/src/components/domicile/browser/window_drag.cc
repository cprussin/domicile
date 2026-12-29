// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/window_drag.h"

#include <string_view>
#include <utility>

#include "base/base64.h"
#include "base/logging.h"
#include "base/strings/string_split.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "ui/base/clipboard/clipboard_constants.h"

namespace domicile {
namespace {

constexpr std::string_view kImage = "image/";

// The UTF-16 of `bytes`, as they lie: little endian on every machine we run.
std::u16string Utf16Of(std::string_view bytes) {
  std::u16string text;
  text.reserve(bytes.size() / 2);
  for (size_t i = 0; i + 1 < bytes.size(); i += 2) {
    text.push_back(static_cast<char16_t>(
        static_cast<uint8_t>(bytes[i]) |
        (static_cast<uint8_t>(bytes[i + 1]) << 8)));
  }
  return text;
}

// Text as a client writes it: UTF-8, unless it says UTF-16 with a mark, as
// Firefox does. Some end it with a NUL.
std::u16string TextOf(std::string_view bytes) {
  std::u16string text = bytes.starts_with("\xff\xfe")
                            ? Utf16Of(bytes.substr(2))
                            : base::UTF8ToUTF16(bytes);
  while (text.ends_with(u'\0')) {
    text.pop_back();
  }
  return text;
}

// Only a web address: a page opens a dropped link in place of itself.
GURL WebAddress(std::string_view address) {
  GURL url(address);
  return url.SchemeIsHTTPOrHTTPS() ? url : GURL();
}

GURL FirstWebAddress(std::string_view uri_list) {
  for (std::string_view line : base::SplitStringPiece(
           uri_list, "\r\n", base::TRIM_WHITESPACE,
           base::SPLIT_WANT_NONEMPTY)) {
    if (GURL url = WebAddress(line); url.is_valid()) {
      return url;
    }
  }
  return GURL();
}

// `text/x-moz-url`: the address and its title, a line each, in UTF-16.
void ReadTitledLink(std::string_view bytes, WindowDragContents& contents) {
  const std::vector<std::u16string> lines =
      base::SplitString(Utf16Of(bytes), u"\r\n", base::TRIM_WHITESPACE,
                        base::SPLIT_WANT_NONEMPTY);
  if (lines.empty()) {
    return;
  }
  if (GURL url = WebAddress(base::UTF16ToUTF8(lines[0])); url.is_valid()) {
    contents.link = std::move(url);
    contents.title = lines.size() > 1 ? lines[1] : std::u16string();
  }
}

void ReadItem(std::string_view type,
              std::string bytes,
              WindowDragContents& contents) {
  if (type == ui::kMimeTypeUriList) {
    contents.files = ui::URIListToFileInfos(bytes);
    if (contents.link.is_empty()) {
      contents.link = FirstWebAddress(bytes);
    }
  } else if (type == ui::kMimeTypeMozillaUrl) {
    ReadTitledLink(bytes, contents);
  } else if (type == ui::kMimeTypeHtml) {
    contents.html = TextOf(bytes);
  } else if (type.starts_with(kImage)) {
    contents.image.assign(bytes.begin(), bytes.end());
    contents.image_extension = std::string(type.substr(kImage.size()));
  } else {
    // The compositor asks for nothing else but plain text, by one of its
    // names.
    contents.text = TextOf(bytes);
  }
}

}  // namespace

WindowDragContents::WindowDragContents() = default;
WindowDragContents::WindowDragContents(WindowDragContents&&) = default;
WindowDragContents& WindowDragContents::operator=(WindowDragContents&&) =
    default;
WindowDragContents::~WindowDragContents() = default;

WindowDragContents WindowDragContentsOf(const wire::HostLineWindowDrag& line) {
  WindowDragContents contents;
  for (const wire::DragItem& item : line.items) {
    std::string bytes;
    if (item.mime_types.empty() || !base::Base64Decode(item.data, &bytes)) {
      LOG(ERROR) << "domicile: the compositor sent a `window_drag` item with "
                    "no type or no base64.";
      continue;
    }
    ReadItem(item.mime_types[0], std::move(bytes), contents);
  }
  return contents;
}

}  // namespace domicile
