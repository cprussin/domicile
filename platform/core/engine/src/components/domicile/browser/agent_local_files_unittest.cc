// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include "components/domicile/browser/agent_local_files.h"

#include "testing/gtest/include/gtest/gtest.h"
#include "url/gurl.h"

namespace domicile {
namespace {

constexpr char kNotes[] = "file:///home/me/notes.html";

TEST(AgentLocalFilesTest, AnotherFileOrAFolderIsAnotherFile) {
  for (const char* to :
       {"file:///home/me/letters.html", "file:///home/me/",
        "file:///home/me/notes.html/", "file://server/home/me/notes.html"}) {
    EXPECT_TRUE(LeadsToAnotherFile(GURL(kNotes), GURL(to))) << to;
  }
}

TEST(AgentLocalFilesTest, TheSameFileIsNot) {
  for (const char* to :
       {"file:///home/me/notes.html", "file:///home/me/notes.html?page=2",
        "file:///home/me/notes.html#end"}) {
    EXPECT_FALSE(LeadsToAnotherFile(GURL(kNotes), GURL(to))) << to;
  }
}

// A frame that shows nothing yet, in a page that shows a file.
TEST(AgentLocalFilesTest, AFileInAnEmptyFrameIsAnotherFile) {
  EXPECT_TRUE(LeadsToAnotherFile(GURL(), GURL(kNotes)));
  EXPECT_TRUE(LeadsToAnotherFile(GURL("about:blank"), GURL(kNotes)));
}

TEST(AgentLocalFilesTest, AWebsiteIsNoFile) {
  EXPECT_FALSE(LeadsToAnotherFile(GURL(kNotes), GURL("https://example.com/")));
}

}  // namespace
}  // namespace domicile
