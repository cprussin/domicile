// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_drag.h"

#include <utility>

#include "base/base64.h"
#include "base/check_op.h"
#include "base/containers/span.h"
#include "base/files/file_path.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/synchronization/lock.h"
#include "base/thread_annotations.h"
#include "ui/base/clipboard/clipboard_constants.h"

namespace domicile {
namespace {

struct Carried {
  base::Lock lock;
  std::optional<PageDragContents> contents GUARDED_BY(lock);
};

Carried& Slot() {
  static base::NoDestructor<Carried> carried;
  return *carried;
}

base::DictValue Item(std::vector<std::string> mime_types,
                     base::span<const uint8_t> data) {
  base::ListValue types;
  for (std::string& mime_type : mime_types) {
    types.Append(std::move(mime_type));
  }
  base::DictValue item;
  item.Set("mime_types", std::move(types));
  item.Set("data", base::Base64Encode(data));
  return item;
}

// The longest name most file systems take, and well inside the 4096 bytes of a
// Wayland message: a type past that disconnects the window it is offered to.
constexpr size_t kLongestName = 255;

std::string Shortened(const std::string& name) {
  if (name.size() <= kLongestName) {
    return name;
  }
  const base::FilePath path = base::FilePath::FromUTF8Unsafe(name);
  const std::string extension = path.FinalExtension();
  CHECK_LT(extension.size(), kLongestName);
  return base::StrCat(
      {base::TruncateUTF8ToByteSize(path.RemoveFinalExtension().value(),
                                    kLongestName - extension.size()),
       extension});
}

// The name goes in quotes, as Chromium's Wayland drags write it.
std::string FileType(const std::string& name) {
  std::string quoted = Shortened(name);
  base::ReplaceChars(quoted, "\\", "\\\\", &quoted);
  base::ReplaceChars(quoted, "\"", "\\\"", &quoted);
  return base::StrCat({ui::kMimeTypeOctetStream, ";name=\"", quoted, "\""});
}

}  // namespace

PageDragContents::PageDragContents() = default;
PageDragContents::PageDragContents(PageDragContents&&) = default;
PageDragContents& PageDragContents::operator=(PageDragContents&&) = default;
PageDragContents::~PageDragContents() = default;

base::ListValue PageDragItems(const PageDragContents& contents) {
  if (!contents.files.empty()) {
    base::ListValue files;
    files.Append(
        Item({ui::kMimeTypeUriList},
             base::as_byte_span(ui::FileInfosToURIList(contents.files))));
    return files;
  }
  std::u16string titled;
  bool text_is_a_link = false;
  std::string addresses;
  for (const DraggedLink& link : contents.links) {
    if (!link.url.SchemeIsHTTPOrHTTPS()) {
      continue;
    }
    if (!titled.empty()) {
      titled += u"\n";
    }
    // One line each, so a title can't add an address.
    titled += base::StrCat(
        {base::UTF8ToUTF16(link.url.spec()), u"\n",
         base::CollapseWhitespace(link.title,
                                  /*trim_sequences_with_line_breaks=*/false)});
    text_is_a_link |=
        contents.text && *contents.text == base::UTF8ToUTF16(link.url.spec());
    base::StrAppend(&addresses, {link.url.spec(), "\r\n"});
  }

  base::ListValue items;
  if (!addresses.empty()) {
    items.Append(
        Item({ui::kMimeTypeMozillaUrl}, base::as_byte_span(titled)));
    items.Append(
        Item({ui::kMimeTypeUriList}, base::as_byte_span(addresses)));
  }
  if (contents.html) {
    items.Append(Item({ui::kMimeTypeHtml},
                      base::as_byte_span(base::UTF16ToUTF8(*contents.html))));
  }
  // A link with no words of its own is its address, for a window that takes
  // only text. Beside an image the address would be typed in with it, and
  // Chromium sets it as every dragged image's text.
  std::string text;
  if (contents.image.empty()) {
    text = contents.text
               ? base::UTF16ToUTF8(*contents.text)
               : std::string(
                     base::TrimWhitespaceASCII(addresses, base::TRIM_ALL));
  } else if (contents.text && !text_is_a_link) {
    text = base::UTF16ToUTF8(*contents.text);
  }
  if (!text.empty()) {
    items.Append(Item({ui::kMimeTypeUtf8PlainText, ui::kMimeTypePlainText},
                      base::as_byte_span(text)));
  }
  if (!contents.image.empty()) {
    items.Append(Item({FileType(contents.image_name), contents.image_type},
                      contents.image));
  }
  return items;
}

void CarryPageDrag(PageDragContents contents) {
  Carried& carried = Slot();
  base::AutoLock hold(carried.lock);
  carried.contents = std::move(contents);
}

std::optional<base::ListValue> TakePageDragItems() {
  std::optional<PageDragContents> contents;
  {
    Carried& carried = Slot();
    base::AutoLock hold(carried.lock);
    contents = std::exchange(carried.contents, std::nullopt);
  }
  if (!contents) {
    return std::nullopt;
  }
  return PageDragItems(*contents);
}

}  // namespace domicile
