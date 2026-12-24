// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/window_drag.h"

#include <string>
#include <utility>
#include <vector>

#include "base/base64.h"
#include "base/containers/span.h"
#include "testing/gtest/include/gtest/gtest.h"

namespace domicile {
namespace {

wire::DragItem Item(const std::string& type, const std::string& data) {
  wire::DragItem item;
  item.mime_types = {type};
  item.data = base::Base64Encode(data);
  return item;
}

WindowDragContents Dragged(std::vector<wire::DragItem> items) {
  wire::HostLineWindowDrag line;
  line.serial = 1;
  line.items = std::move(items);
  return WindowDragContentsOf(line);
}

std::string BytesOf(const std::u16string& text) {
  const base::span<const uint8_t> bytes = base::as_byte_span(text);
  return std::string(bytes.begin(), bytes.end());
}

TEST(WindowDragTest, AFileManagersFiles) {
  const WindowDragContents contents = Dragged(
      {Item("text/uri-list",
            "file:///home/u/a%20b.txt\r\nfile:///home/u/caf%C3%A9\r\n")});

  ASSERT_EQ(contents.files.size(), 2u);
  EXPECT_EQ(contents.files[0].path.AsUTF8Unsafe(), "/home/u/a b.txt");
  EXPECT_EQ(contents.files[1].path.AsUTF8Unsafe(), "/home/u/caf\xc3\xa9");
  EXPECT_TRUE(contents.link.is_empty());
}

TEST(WindowDragTest, ABrowsersLinkKeepsItsTitle) {
  const WindowDragContents contents = Dragged(
      {Item("text/uri-list", "https://site.example/a\r\n"),
       Item("text/x-moz-url", BytesOf(u"https://site.example/a\nA page"))});

  EXPECT_TRUE(contents.files.empty());
  EXPECT_EQ(contents.link, GURL("https://site.example/a"));
  EXPECT_EQ(contents.title, u"A page");
}

TEST(WindowDragTest, OnlyAWebAddressIsALink) {
  const WindowDragContents contents =
      Dragged({Item("text/uri-list", "javascript:alert(1)\r\n"),
               Item("text/x-moz-url", BytesOf(u"domicile://settings\nx"))});

  EXPECT_TRUE(contents.link.is_empty());
  EXPECT_TRUE(contents.title.empty());
}

TEST(WindowDragTest, Words) {
  const WindowDragContents contents =
      Dragged({Item("text/plain;charset=utf-8", std::string("caf\xc3\xa9\0", 6)),
               Item("text/html", "\xff\xfe" + BytesOf(u"<b>caf\u00e9</b>"))});

  EXPECT_EQ(contents.text, u"caf\u00e9");
  EXPECT_EQ(contents.html, u"<b>caf\u00e9</b>");
}

TEST(WindowDragTest, AnImage) {
  const WindowDragContents contents = Dragged({Item("image/png", "png!")});

  EXPECT_EQ(std::string(contents.image.begin(), contents.image.end()), "png!");
  EXPECT_EQ(contents.image_extension, "png");
}

TEST(WindowDragTest, AnItemThatCannotBeReadIsLeftOut) {
  wire::DragItem broken;
  broken.mime_types = {"text/plain"};
  broken.data = "not base64!";
  const WindowDragContents contents =
      Dragged({broken, wire::DragItem(), Item("text/html", "<b>")});

  EXPECT_FALSE(contents.text);
  EXPECT_EQ(contents.html, u"<b>");
}

}  // namespace
}  // namespace domicile
