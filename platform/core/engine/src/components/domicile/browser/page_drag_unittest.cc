// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/page_drag.h"

#include <algorithm>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/base64.h"
#include "base/files/file_path.h"
#include "base/strings/utf_string_conversions.h"
#include "components/domicile/browser/page_drag_drop_data.h"
#include "content/public/common/drop_data.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"

namespace domicile {
namespace {

// What `items` offers as `mime_type`, or nullopt where it offers no such type.
std::optional<std::string> Offered(const base::ListValue& items,
                                   std::string_view mime_type) {
  for (const base::Value& item : items) {
    for (const base::Value& type : *item.GetDict().FindList("mime_types")) {
      if (type.GetString() == mime_type) {
        std::string data;
        EXPECT_TRUE(
            base::Base64Decode(*item.GetDict().FindString("data"), &data));
        return data;
      }
    }
  }
  return std::nullopt;
}

PageDragContents ALink(std::string_view url) {
  PageDragContents contents;
  contents.links.push_back({GURL(url), u"A title"});
  return contents;
}

TEST(PageDragTest, AnImageIsAFileUnderItsNameAndItsOwnType) {
  content::DropData data;
  data.url_infos.emplace_back(GURL("https://example.com/cat.png"), u"");
  data.text = u"https://example.com/cat.png";
  data.file_contents = {'c', 'a', 't'};
  data.file_contents_source_url = GURL("file:///a%20cat.png");
  data.file_contents_filename_extension = "png";

  const base::ListValue items = PageDragItems(ContentsOfDrop(data));

  EXPECT_EQ(Offered(items, "application/octet-stream;name=\"a cat.png\""),
            "cat");
  EXPECT_EQ(Offered(items, "image/png"), "cat");
  EXPECT_EQ(Offered(items, "text/uri-list"), "https://example.com/cat.png\r\n");
  // A window that takes text and files would type the address in too.
  EXPECT_EQ(Offered(items, "text/plain"), std::nullopt);
}

TEST(PageDragTest, ContentsThatAreNoImageAreNotOffered) {
  content::DropData data;
  data.file_contents = {'c', 'a', 't'};
  data.file_contents_source_url = GURL("file:///cat.sh");
  data.file_contents_filename_extension = "sh";

  EXPECT_TRUE(PageDragItems(ContentsOfDrop(data)).empty());
}

TEST(PageDragTest, ANameWithQuotesStaysOneName) {
  PageDragContents contents;
  contents.image = {'c', 'a', 't'};
  contents.image_name = "a\"b\\c.png";
  contents.image_type = "image/png";

  EXPECT_EQ(Offered(PageDragItems(contents),
                    "application/octet-stream;name=\"a\\\"b\\\\c.png\""),
            "cat");
}

// A Wayland message past 4096 bytes disconnects the window it goes to.
TEST(PageDragTest, ALongNameIsCutAndKeepsItsExtension) {
  PageDragContents contents;
  contents.image = {'c', 'a', 't'};
  contents.image_name = std::string(5000, 'a') + ".png";
  contents.image_type = "image/png";

  EXPECT_EQ(Offered(PageDragItems(contents),
                    "application/octet-stream;name=\"" +
                        std::string(251, 'a') + ".png\""),
            "cat");
}

TEST(PageDragTest, ATitleCannotAddAnAddress) {
  PageDragContents contents = ALink("https://example.com/");
  contents.links[0].title = u"A\nfile:///etc/passwd";

  const std::optional<std::string> titled =
      Offered(PageDragItems(contents), "text/x-moz-url");
  ASSERT_TRUE(titled);
  // One line break, in UTF-16: the one between the address and its title.
  EXPECT_EQ(std::ranges::count(*titled, '\n'), 1);
}

TEST(PageDragTest, ALinkIsItsAddressAndTitle) {
  const base::ListValue items = PageDragItems(ALink("https://example.com/"));

  EXPECT_EQ(Offered(items, "text/uri-list"), "https://example.com/\r\n");
  EXPECT_EQ(Offered(items, "text/plain"), "https://example.com/");
  EXPECT_EQ(Offered(items, "text/plain;charset=utf-8"), "https://example.com/");
  const std::optional<std::string> titled = Offered(items, "text/x-moz-url");
  ASSERT_TRUE(titled);
  const std::u16string expected = u"https://example.com/\nA title";
  EXPECT_EQ(*titled, std::string(reinterpret_cast<const char*>(expected.data()),
                                 expected.size() * sizeof(char16_t)));
}

TEST(PageDragTest, FilesGoAloneAsTheirAddresses) {
  content::DropData data;
  data.text = u"/home/me/a b.txt";
  data.filenames.emplace_back(base::FilePath("/home/me/a b.txt"),
                              base::FilePath());
  data.filenames.emplace_back(base::FilePath("/home/me/c"), base::FilePath());

  const base::ListValue items = PageDragItems(ContentsOfDrop(data));

  EXPECT_EQ(items.size(), 1u);
  const std::optional<std::string> files = Offered(items, "text/uri-list");
  ASSERT_TRUE(files);
  EXPECT_TRUE(files->starts_with(
      "file:///home/me/a%20b.txt\r\nfile:///home/me/c"));
}

// A page picks its drag's contents, and a window that is dropped a `file:`
// address opens the file.
TEST(PageDragTest, APageCannotDropAFileItNames) {
  EXPECT_TRUE(PageDragItems(ALink("file:///etc/passwd")).empty());
}

TEST(PageDragTest, TextAndHtmlGoAsThemselves) {
  PageDragContents contents = ALink("https://example.com/");
  contents.text = u"caf\u00e9";
  contents.html = u"<b>caf\u00e9</b>";

  const base::ListValue items = PageDragItems(contents);

  EXPECT_EQ(Offered(items, "text/plain"), "caf\xc3\xa9");
  EXPECT_EQ(Offered(items, "text/html"), "<b>caf\xc3\xa9</b>");
}

TEST(PageDragTest, ADragIsTakenOnce) {
  CarryPageDrag(ALink("https://example.com/"));

  EXPECT_TRUE(TakePageDragItems());
  EXPECT_FALSE(TakePageDragItems());
}

}  // namespace
}  // namespace domicile
